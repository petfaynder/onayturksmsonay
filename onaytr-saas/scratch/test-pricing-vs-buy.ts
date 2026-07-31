import prisma from '../lib/db';
import { FiveSimProvider } from '../lib/providers/5sim';
import { HeroSmsProvider } from '../lib/providers/herosms';
import { ECCEngine } from '../lib/ecc';
import { SYSTEM_TO_HEROSMS_COUNTRY, SYSTEM_TO_HEROSMS_SERVICE } from '../lib/utils/mappings';

async function main() {
  const country = 'usa';
  const product = 'whatsapp';

  const providers = await prisma.apiProvider.findMany({ where: { isActive: true } });
  const fiveSimDb = providers.find(p => p.name === '5sim');
  const heroSmsDb = providers.find(p => p.name === 'herosms');

  const exchangeRate = await ECCEngine.getUsdToTryRate();
  const globalMargin = await ECCEngine.getGlobalMargin();

  console.log("Exchange Rate:", exchangeRate);
  console.log("Global Margin:", globalMargin);

  const dbService = await prisma.service.findFirst({ where: { providerCode: product, isActive: true } });
  const dbCountry = await prisma.country.findFirst({ where: { providerCode: country, isActive: true } });

  console.log("dbService margins:", dbService?.margin5sim, dbService?.marginHerosms);
  console.log("dbCountry margins:", dbCountry?.margin5sim, dbCountry?.marginHerosms);

  // 1. GET PRICES (Global endpoint vs Specific endpoint)
  let p5_all: any = {};
  let p5_specific: any = {};
  if (fiveSimDb) {
    const fiveSim = new FiveSimProvider(fiveSimDb.apiKey);
    p5_all = await fiveSim.getPrices();
    p5_specific = await fiveSim.getPrices(country, product);
  }

  console.log("5sim ALL[usa][whatsapp]:", JSON.stringify(p5_all?.[country]?.[product]));
  console.log("5sim SPECIFIC:", JSON.stringify(p5_specific));

  let hero_all: any = {};
  let hero_specific: any = {};
  const heroCountryId = SYSTEM_TO_HEROSMS_COUNTRY[country];
  const heroServiceCode = SYSTEM_TO_HEROSMS_SERVICE[product];
  if (heroSmsDb && heroCountryId !== undefined && heroServiceCode) {
    const heroSms = new HeroSmsProvider(heroSmsDb.apiKey);
    hero_all = await heroSms.getPrices();
    hero_specific = await heroSms.getPrices(heroCountryId, heroServiceCode);
  }

  console.log("HeroSMS ALL[187][wa]:", JSON.stringify(hero_all?.[187]?.[heroServiceCode]));
  console.log("HeroSMS SPECIFIC:", JSON.stringify(hero_specific));
}

main().catch(console.error).finally(() => prisma.$disconnect());
