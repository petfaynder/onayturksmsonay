import { NextResponse } from 'next/server';
import prisma from '@/lib/db';
import { HeroSmsProvider } from '@/lib/providers/herosms';
import { ECCEngine } from '@/lib/ecc';
import { SYSTEM_TO_HEROSMS_COUNTRY, HEROSMS_TO_SYSTEM_SERVICE } from '@/lib/utils/mappings';
import { auth } from '@/auth';

export const dynamic = 'force-dynamic';

interface RentRawCache {
  results: { countryCode: string; data: any; success: boolean }[];
  exchangeRate: number;
}

declare const globalThis: {
  cachedRentRawPrices: RentRawCache | null;
  lastRentFetchTime: number;
  inflightRentPricingPromise: Promise<RentRawCache> | null | undefined;
  providerAuthCooldownUntil: Map<string, number> | undefined;
} & typeof global;

const CACHE_TTL_MS = 5 * 60 * 1000;
const AUTH_ERROR_COOLDOWN_MS = 10 * 60 * 1000;

export const RENT_DURATIONS = [
  { label: '1 Gün', hours: 24 },
  { label: '3 Gün', hours: 72 },
  { label: '1 Hafta', hours: 168 },
  { label: '2 Hafta', hours: 336 },
  { label: '1 Ay', hours: 720 },
];

async function fetchRentRawPrices(): Promise<RentRawCache> {
  if (globalThis.inflightRentPricingPromise) {
    return globalThis.inflightRentPricingPromise;
  }

  const promise = (async (): Promise<RentRawCache> => {
    try {
      if (!globalThis.providerAuthCooldownUntil) {
        globalThis.providerAuthCooldownUntil = new Map();
      }
      const cooldownUntil = globalThis.providerAuthCooldownUntil.get('herosms') || 0;
      if (Date.now() < cooldownUntil) {
        return globalThis.cachedRentRawPrices || { results: [], exchangeRate: 50.0 };
      }

      const provider = await prisma.apiProvider.findFirst({
        where: { name: 'herosms', isActive: true },
      });

      if (!provider || !provider.apiKey) {
        return { results: [], exchangeRate: 50.0 };
      }

      const heroSms = new HeroSmsProvider(provider.apiKey);
      const activeCountries = await prisma.country.findMany({ where: { isActive: true } });
      const countriesToFetch = activeCountries.filter(
        (c) => SYSTEM_TO_HEROSMS_COUNTRY[c.providerCode.toLowerCase()] !== undefined
      );

      const results: { countryCode: string; data: any; success: boolean }[] = [];

      // Probe first country before fanning out to avoid 180 failed requests on BAD_KEY
      if (countriesToFetch.length > 0) {
        const first = countriesToFetch[0];
        const firstId = SYSTEM_TO_HEROSMS_COUNTRY[first.providerCode.toLowerCase()];
        try {
          const rawData = await heroSms.getRentServicesAndCountries(24, firstId);
          results.push({ countryCode: first.providerCode, data: rawData, success: true });
        } catch (err: any) {
          const msg = err?.message || String(err);
          if (/BAD_KEY|Unauthorized|401|403|NO_KEY/i.test(msg)) {
            globalThis.providerAuthCooldownUntil.set('herosms', Date.now() + AUTH_ERROR_COOLDOWN_MS);
            console.warn(`[rent-pricing] HeroSMS BAD_KEY/Unauthorized; 10 dk devre kesiciye alındı.`);
            const exchangeRate = await ECCEngine.getUsdToTryRate().catch(() => 50.0);
            const fallback = { results: [], exchangeRate };
            globalThis.cachedRentRawPrices = fallback;
            globalThis.lastRentFetchTime = Date.now();
            return fallback;
          }
          results.push({ countryCode: first.providerCode, data: null, success: false });
        }

        // Bounded concurrency chunks of 10 for remaining countries
        const remaining = countriesToFetch.slice(1);
        const BATCH_SIZE = 10;
        for (let i = 0; i < remaining.length; i += BATCH_SIZE) {
          const batch = remaining.slice(i, i + BATCH_SIZE);
          const batchRes = await Promise.all(
            batch.map(async (c) => {
              const heroCountryId = SYSTEM_TO_HEROSMS_COUNTRY[c.providerCode.toLowerCase()];
              try {
                const rawData = await heroSms.getRentServicesAndCountries(24, heroCountryId);
                return { countryCode: c.providerCode, data: rawData, success: true };
              } catch {
                return { countryCode: c.providerCode, success: false, data: null };
              }
            })
          );
          results.push(...batchRes);
        }
      }

      const exchangeRate = await ECCEngine.getUsdToTryRate().catch(() => 50.0);
      const snapshot = { results, exchangeRate };
      globalThis.cachedRentRawPrices = snapshot;
      globalThis.lastRentFetchTime = Date.now();
      return snapshot;
    } finally {
      globalThis.inflightRentPricingPromise = null;
    }
  })();

  globalThis.inflightRentPricingPromise = promise;
  return promise;
}

export async function GET() {
  try {
    const now = Date.now();

    if (globalThis.cachedRentRawPrices === undefined) {
      globalThis.cachedRentRawPrices = null;
      globalThis.lastRentFetchTime = 0;
    }

    const cacheValid = globalThis.cachedRentRawPrices && now - globalThis.lastRentFetchTime < CACHE_TTL_MS;
    const { results, exchangeRate } =
      cacheValid && globalThis.cachedRentRawPrices
        ? globalThis.cachedRentRawPrices
        : await fetchRentRawPrices();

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

    const [globalMargin, userMarginOverride, activeCountries, activeServices] = await Promise.all([
      ECCEngine.getGlobalMargin(),
      ECCEngine.getTierMargin(userRole, userTier),
      prisma.country.findMany({ where: { isActive: true } }),
      prisma.service.findMany({ where: { isActive: true } }),
    ]);

    const getMarginForUser = (baseMargin: number) => {
      if (userMarginOverride < globalMargin && globalMargin > 0) {
        return +(baseMargin * (userMarginOverride / globalMargin)).toFixed(2);
      }
      return baseMargin;
    };

    const activeCountryMap = new Map(activeCountries.map((c) => [c.providerCode, c]));
    const activeServiceMap = new Map(activeServices.map((s) => [s.providerCode, s]));

    const appsMap = new Map<string, { count: number; minPrice: number }>();
    const countriesMap = new Map<string, any>();
    const formattedData: any = {};

    for (const res of results) {
      if (!res.success || !res.data || !res.data.services) continue;

      const countryCode = res.countryCode;
      const dbCountry = activeCountryMap.get(countryCode);
      if (!dbCountry) continue;

      formattedData[countryCode] = {};
      let countryTotalCount = 0;
      let countryMinPrice = Infinity;

      for (const [heroServiceCode, serviceData] of Object.entries(res.data.services as Record<string, any>)) {
        if (typeof serviceData !== 'object' || !serviceData) continue;

        const systemServiceCode = HEROSMS_TO_SYSTEM_SERVICE[heroServiceCode] || heroServiceCode;
        const dbService = activeServiceMap.get(systemServiceCode);
        if (!dbService) continue;

        const count = Number(serviceData.quantity) || 0;
        const costUsd = Number(serviceData.price) || 0;

        if (costUsd > 0 && count > 0) {
          const baseMargin =
            (dbService as any).marginRent ??
            dbService.margin5sim ??
            (dbCountry as any).marginRent ??
            dbCountry.margin5sim ??
            globalMargin;
          const marginToUse = getMarginForUser(baseMargin);

          const costTry = costUsd * exchangeRate;
          const sellTry = costTry * (1 + marginToUse / 100);
          const finalPrice = Number(sellTry.toFixed(2));

          const ops: any = {};
          ops['any'] = {
            count,
            basePriceTry: finalPrice,
            priceTry: finalPrice,
          };

          if (res.data.operators && typeof res.data.operators === 'object') {
            const operatorKeys = Object.keys(res.data.operators);
            const operatorCount = operatorKeys.length;
            for (const opName of Object.values(res.data.operators)) {
              if (opName && opName !== 'any') {
                ops[opName as string] = {
                  count: Math.ceil(count / operatorCount),
                  basePriceTry: finalPrice,
                  priceTry: finalPrice,
                };
              }
            }
          }

          formattedData[countryCode][systemServiceCode] = {
            operators: ops,
            minPrice: finalPrice,
            totalCount: count,
          };

          countryTotalCount += count;
          if (finalPrice < countryMinPrice) countryMinPrice = finalPrice;

          const existing = appsMap.get(systemServiceCode);
          appsMap.set(
            systemServiceCode,
            existing
              ? { count: existing.count + count, minPrice: Math.min(existing.minPrice, finalPrice) }
              : { count, minPrice: finalPrice }
          );
        }
      }

      if (countryTotalCount > 0) {
        countriesMap.set(countryCode, {
          code: countryCode,
          name: dbCountry.name,
          flagCode: dbCountry.flagCode || 'tr',
          minPrice: countryMinPrice === Infinity ? 0 : countryMinPrice,
          totalCount: countryTotalCount,
        });
      }
    }

    const serviceSortOrder = new Map(activeServices.map((s) => [s.providerCode, s.sortOrder]));
    const appsList = Array.from(appsMap.entries())
      .map(([name, data]) => ({
        name,
        displayName: activeServiceMap.get(name)?.name || name,
        ...data,
      }))
      .sort((a, b) => {
        const orderA = serviceSortOrder.get(a.name) ?? 9999;
        const orderB = serviceSortOrder.get(b.name) ?? 9999;
        if (orderA !== orderB) return orderA - orderB;
        return b.count - a.count;
      });

    const countriesList = Array.from(countriesMap.values()).sort((a, b) =>
      a.name.localeCompare(b.name, 'tr')
    );

    const result = {
      apps: appsList,
      countries: countriesList,
      prices: formattedData,
      durations: RENT_DURATIONS,
      provider: 'herosms',
    };

    return NextResponse.json(result, {
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
        Pragma: 'no-cache',
        Expires: '0',
      },
    });
  } catch (error: any) {
    console.error('Rent Pricing API Error:', error);
    return NextResponse.json({ error: 'Fiyatlar alınamadı: ' + error.message }, { status: 500 });
  }
}
