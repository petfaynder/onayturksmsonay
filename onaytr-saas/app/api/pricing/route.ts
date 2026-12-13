import { NextResponse } from 'next/server';
import prisma from '@/lib/db';
import { FiveSimProvider } from '@/lib/providers/5sim';
import { HeroSmsProvider } from '@/lib/providers/herosms';
import { ECCEngine } from '@/lib/ecc';
import { SYSTEM_TO_HEROSMS_COUNTRY, SYSTEM_TO_HEROSMS_SERVICE } from '@/lib/utils/mappings';
import { auth } from '@/auth';

export const dynamic = 'force-dynamic';

interface RawPricingCache {
  fiveSim: any;
  heroSms: any;
  exchangeRate: number;
}

declare const globalThis: {
  cachedRawPrices: RawPricingCache | null;
  cachedProcessedPricing: Map<string, { timestamp: number; data: any }> | undefined;
  lastFetchTime: number;
  inflightRawPricingPromise: Promise<RawPricingCache> | null | undefined;
  providerAuthCooldownUntil: Map<string, number> | undefined;
} & typeof global;

const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes fresh cache for raw provider calls
const STALE_MAX_MS = 30 * 60 * 1000; // Serve stale up to 30 minutes while refreshing in background
const PROCESSED_CACHE_TTL_MS = 3 * 60 * 1000; // 3 minutes cache for tier pricing results
const AUTH_ERROR_COOLDOWN_MS = 10 * 60 * 1000; // 10 min circuit-breaker on BAD_KEY / 401 / 403

interface PriceLine {
  provider: '5sim' | 'herosms';
  operator: string;
  count: number;
  costUsd: number;
  priceTry: number;
  profitTry: number;
}

function isProviderInAuthCooldown(name: string): boolean {
  if (!globalThis.providerAuthCooldownUntil) {
    globalThis.providerAuthCooldownUntil = new Map();
  }
  const until = globalThis.providerAuthCooldownUntil.get(name);
  if (!until) return false;
  if (Date.now() >= until) {
    globalThis.providerAuthCooldownUntil.delete(name);
    return false;
  }
  return true;
}

function recordProviderError(name: string, message: string) {
  if (/BAD_KEY|Unauthorized|401|403|NO_KEY/i.test(message)) {
    if (!globalThis.providerAuthCooldownUntil) {
      globalThis.providerAuthCooldownUntil = new Map();
    }
    globalThis.providerAuthCooldownUntil.set(name, Date.now() + AUTH_ERROR_COOLDOWN_MS);
    console.warn(`[pricing] ${name} kimlik doğrulama hatası (${message.slice(0, 80)}); 10 dk devre kesiciye alındı.`);
  } else {
    console.error(`[pricing] ${name} fetch failed:`, message.slice(0, 140));
  }
}

async function fetchRawProviderPrices(): Promise<RawPricingCache> {
  if (globalThis.inflightRawPricingPromise) {
    return globalThis.inflightRawPricingPromise;
  }

  const promise = (async (): Promise<RawPricingCache> => {
    const prev = globalThis.cachedRawPrices;
    let rawPrices5sim: any = prev?.fiveSim || {};
    let rawPricesHerosms: any = prev?.heroSms || {};
    let exchangeRate = prev?.exchangeRate || 50.0;

    try {
      const providers = await prisma.apiProvider.findMany({
        where: { isActive: true },
      });

      const fiveSimDb = providers.find((p) => p.name === '5sim');
      const heroSmsDb = providers.find((p) => p.name === 'herosms');

      const tasks: Promise<void>[] = [];

      if (fiveSimDb && fiveSimDb.apiKey && !isProviderInAuthCooldown('5sim')) {
        tasks.push(
          (async () => {
            try {
              const fiveSim = new FiveSimProvider(fiveSimDb.apiKey);
              const fetched = await fiveSim.getPrices();
              if (fetched && typeof fetched === 'object') {
                rawPrices5sim = fetched;
              }
            } catch (err: any) {
              recordProviderError('5sim', err?.message || String(err));
            }
          })()
        );
      }

      if (heroSmsDb && heroSmsDb.apiKey && !isProviderInAuthCooldown('herosms')) {
        tasks.push(
          (async () => {
            try {
              const heroSms = new HeroSmsProvider(heroSmsDb.apiKey);
              const fetched = await heroSms.getPrices();
              if (fetched && typeof fetched === 'object') {
                rawPricesHerosms = fetched;
              }
            } catch (err: any) {
              recordProviderError('herosms', err?.message || String(err));
            }
          })()
        );
      }

      tasks.push(
        (async () => {
          try {
            exchangeRate = await ECCEngine.getUsdToTryRate();
          } catch {
            // keep previous exchangeRate
          }
        })()
      );

      await Promise.all(tasks);

      const snapshot: RawPricingCache = {
        fiveSim: rawPrices5sim,
        heroSms: rawPricesHerosms,
        exchangeRate,
      };
      globalThis.cachedRawPrices = snapshot;
      globalThis.lastFetchTime = Date.now();
      return snapshot;
    } finally {
      globalThis.inflightRawPricingPromise = null;
    }
  })();

  globalThis.inflightRawPricingPromise = promise;
  return promise;
}

export async function GET() {
  try {
    const now = Date.now();

    // 1. Resolve user tier & role first to check processed cache
    const session = await auth();
    let userTier = 'BRONZE';
    let userRole = 'USER';

    if (session?.user?.email) {
      const dbUser = await prisma.user.findUnique({
        where: { email: session.user.email },
        select: { role: true, tierLevel: true },
      });
      if (dbUser) {
        userTier = dbUser.tierLevel;
        userRole = dbUser.role;
      }
    }

    const cacheKey = `${userRole}_${userTier}`;
    if (!globalThis.cachedProcessedPricing) {
      globalThis.cachedProcessedPricing = new Map();
    }
    const cachedProcessed = globalThis.cachedProcessedPricing.get(cacheKey);
    if (cachedProcessed && now - cachedProcessed.timestamp < PROCESSED_CACHE_TTL_MS) {
      return NextResponse.json(cachedProcessed.data, {
        headers: {
          'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
          Pragma: 'no-cache',
          Expires: '0',
        },
      });
    }

    if (globalThis.cachedRawPrices === undefined) {
      globalThis.cachedRawPrices = null;
      globalThis.lastFetchTime = 0;
    }

    const age = now - (globalThis.lastFetchTime || 0);
    let rawSnapshot: RawPricingCache;

    if (globalThis.cachedRawPrices && age < CACHE_TTL_MS) {
      rawSnapshot = globalThis.cachedRawPrices;
    } else if (globalThis.cachedRawPrices && age < STALE_MAX_MS) {
      // Stale-while-revalidate: serve immediately and refresh in background
      rawSnapshot = globalThis.cachedRawPrices;
      fetchRawProviderPrices().catch(() => {});
    } else {
      rawSnapshot = await fetchRawProviderPrices();
    }

    const { fiveSim: rawPrices5sim, heroSms: rawPricesHerosms, exchangeRate } = rawSnapshot;

    const [globalMargin, userTierDiscount, forceProviderSetting, activeCountries, activeServices, activeProviders] =
      await Promise.all([
        ECCEngine.getGlobalMargin(),
        ECCEngine.getTierDiscount(userRole, userTier),
        prisma.systemSetting.findFirst({ where: { key: 'FORCE_PROVIDER' } }),
        prisma.country.findMany({ where: { isActive: true } }),
        prisma.service.findMany({ where: { isActive: true } }),
        prisma.apiProvider.findMany({ where: { isActive: true } }),
      ]);

    const forceProvider = forceProviderSetting?.value || 'auto';
    const has5sim = activeProviders.some((p) => p.name === '5sim');
    const hasHeroSms = activeProviders.some((p) => p.name === 'herosms');

    const appsMap = new Map<string, { count: number; minPrice: number }>();
    const countriesMap = new Map<string, any>();
    const formattedData: any = {};

    const parseHeroSmsProduct = (
      heroCountryId: number,
      heroServiceCode: string
    ): { operator: string; cost: number; count: number }[] => {
      const countryData = rawPricesHerosms?.[heroCountryId];
      if (!countryData) return [];
      const serviceData = countryData[heroServiceCode];
      if (!serviceData) return [];

      const results: { operator: string; cost: number; count: number }[] = [];

      if (typeof serviceData.cost === 'number' && typeof serviceData.count === 'number') {
        results.push({ operator: 'any', cost: serviceData.cost, count: serviceData.count });
      } else {
        for (const [op, opData] of Object.entries(serviceData)) {
          if (opData && typeof opData === 'object') {
            const cost = (opData as any).cost ?? (opData as any).price;
            const count = (opData as any).count ?? (opData as any).qty ?? (opData as any).count;
            if (typeof cost === 'number' && typeof count === 'number') {
              results.push({ operator: op, cost, count });
            }
          } else if (typeof opData === 'number') {
            results.push({ operator: op, cost: opData, count: 99 });
          }
        }
      }
      return results;
    };

    for (const dbCountry of activeCountries) {
      const countryCode = dbCountry.providerCode;
      formattedData[countryCode] = {};

      let countryTotalCount = 0;
      let countryMinPrice = Infinity;
      let countryMaxPrice = 0;

      const country5sim = has5sim ? rawPrices5sim?.[countryCode] : undefined;
      const heroCountryId = hasHeroSms ? SYSTEM_TO_HEROSMS_COUNTRY[countryCode] : undefined;

      for (const dbService of activeServices) {
        const serviceCode = dbService.providerCode;
        const lines: PriceLine[] = [];

        if (country5sim?.[serviceCode]) {
          const operators5sim = country5sim[serviceCode];
          const baseMargin = dbService.margin5sim ?? dbCountry.margin5sim ?? globalMargin;
          for (const [operator, data] of Object.entries(operators5sim as Record<string, any>)) {
            if (data && typeof data.count === 'number' && data.count > 0 && typeof data.cost === 'number') {
              const costTry = data.cost * exchangeRate;
              const sellTry = ECCEngine.calculateFinalPrice(costTry, baseMargin, userTierDiscount);
              lines.push({
                provider: '5sim',
                operator,
                count: data.count,
                costUsd: data.cost,
                priceTry: sellTry,
                profitTry: sellTry - costTry,
              });
            }
          }
        }

        if (heroCountryId !== undefined) {
          const heroServiceCode = SYSTEM_TO_HEROSMS_SERVICE[serviceCode];
          if (heroServiceCode) {
            const heroOperators = parseHeroSmsProduct(heroCountryId, heroServiceCode);
            const baseMargin = dbService.marginHerosms ?? dbCountry.marginHerosms ?? globalMargin;
            for (const op of heroOperators) {
              if (op.count > 0) {
                const costTry = op.cost * exchangeRate;
                const sellTry = ECCEngine.calculateFinalPrice(costTry, baseMargin, userTierDiscount);
                lines.push({
                  provider: 'herosms',
                  operator: op.operator,
                  count: op.count,
                  costUsd: op.cost,
                  priceTry: sellTry,
                  profitTry: sellTry - costTry,
                });
              }
            }
          }
        }

        let activeLines = lines;
        if (forceProvider === '5sim') {
          activeLines = activeLines.filter((l) => l.provider === '5sim');
        } else if (forceProvider === 'herosms') {
          activeLines = activeLines.filter((l) => l.provider === 'herosms');
        }

        if (activeLines.length === 0) continue;

        activeLines.sort((a, b) => a.priceTry - b.priceTry);

        const totalProductCount = activeLines.reduce((acc, curr) => acc + curr.count, 0);
        const cheapestLine = activeLines[0];
        const minPrice = Number(cheapestLine.priceTry.toFixed(2));

        const operatorsMap: Record<string, { count: number; priceTry: number; provider: string; operator: string }> = {};
        for (const line of activeLines) {
          const key = `${line.provider}__${line.operator}`;
          operatorsMap[key] = {
            count: line.count,
            priceTry: Number(line.priceTry.toFixed(2)),
            provider: line.provider,
            operator: line.operator,
          };
        }

        formattedData[countryCode][serviceCode] = {
          operators: operatorsMap,
          minPrice,
          totalCount: totalProductCount,
        };

        countryTotalCount += totalProductCount;
        if (minPrice < countryMinPrice) countryMinPrice = minPrice;
        if (minPrice > countryMaxPrice) countryMaxPrice = minPrice;

        const existingApp = appsMap.get(serviceCode) || { count: 0, minPrice: Infinity };
        appsMap.set(serviceCode, {
          count: existingApp.count + totalProductCount,
          minPrice: Math.min(existingApp.minPrice, minPrice),
        });
      }

      if (countryTotalCount > 0) {
        countriesMap.set(countryCode, {
          name: dbCountry.name,
          code: countryCode,
          count: countryTotalCount,
          minPrice: countryMinPrice,
          maxPrice: countryMaxPrice,
        });
      }
    }

    const serviceSortOrder = new Map(activeServices.map((s) => [s.providerCode, s.sortOrder]));

    const result = {
      exchangeRate,
      globalMargin: userTierDiscount,
      apps: Array.from(appsMap.entries())
        .map(([name, data]) => ({ name, ...data }))
        .sort((a, b) => {
          const orderA = serviceSortOrder.get(a.name) ?? 9999;
          const orderB = serviceSortOrder.get(b.name) ?? 9999;
          if (orderA !== orderB) return orderA - orderB;
          return b.count - a.count;
        }),
      countries: Array.from(countriesMap.values())
        .sort((a, b) => b.count - a.count)
        .slice(0, 250),
      detailedPricing: formattedData,
    };

    if (globalThis.cachedProcessedPricing) {
      globalThis.cachedProcessedPricing.set(cacheKey, { timestamp: now, data: result });
    }

    return NextResponse.json(result, {
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
        Pragma: 'no-cache',
        Expires: '0',
      },
    });
  } catch (error: any) {
    console.error('Pricing API Error:', error);
    return NextResponse.json({ error: 'Failed to fetch pricing' }, { status: 500 });
  }
}
