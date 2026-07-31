import prisma from '../lib/db';
import { FiveSimProvider } from '../lib/providers/5sim';
import { HeroSmsProvider } from '../lib/providers/herosms';
import { ECCEngine } from '../lib/ecc';

async function main() {
  console.log("=== 1. SYSTEM SETTINGS AUDIT ===");
  const settings = await prisma.systemSetting.findMany();
  for (const s of settings) {
    console.log(`Setting: ${s.key} = "${s.value}"`);
  }

  console.log("\n=== 2. SERVICES MARGIN AUDIT ===");
  const services = await prisma.service.findMany({ where: { isActive: true } });
  console.log(`Total Active Services: ${services.length}`);
  for (const s of services) {
    console.log(`Service: [${s.providerCode}] name="${s.name}" margin5sim=${s.margin5sim} marginHerosms=${s.marginHerosms}`);
  }

  console.log("\n=== 3. COUNTRIES MARGIN AUDIT ===");
  const countries = await prisma.country.findMany({ where: { isActive: true } });
  console.log(`Total Active Countries: ${countries.length}`);
  const countriesWithMargin = countries.filter(c => c.margin5sim !== null || c.marginHerosms !== null);
  console.log(`Countries with specific margin: ${countriesWithMargin.length}`);
  for (const c of countriesWithMargin) {
    console.log(`Country: [${c.providerCode}] name="${c.name}" margin5sim=${c.margin5sim} marginHerosms=${c.marginHerosms}`);
  }

  console.log("\n=== 4. EXCHANGE RATE & GLOBAL MARGIN AUDIT ===");
  const exchangeRate = await ECCEngine.getUsdToTryRate();
  const globalMargin = await ECCEngine.getGlobalMargin();
  const bronzeDiscount = await ECCEngine.getTierDiscount('USER', 'BRONZE');
  console.log(`USD->TRY Rate: ${exchangeRate}`);
  console.log(`Global Margin: ${globalMargin}%`);
  console.log(`Bronze User Tier Discount: ${bronzeDiscount}%`);

  console.log("\n=== 5. SAMPLE PRICE CALCULATIONS FOR WHATSAPP (USA) ===");
  const whatsappService = services.find(s => s.providerCode === 'whatsapp');
  const usaCountry = countries.find(c => c.providerCode === 'usa');

  const baseMargin5sim = whatsappService?.margin5sim ?? usaCountry?.margin5sim ?? globalMargin;
  console.log(`Resolved Base Margin for 5sim WhatsApp USA: ${baseMargin5sim}%`);

  const providers = await prisma.apiProvider.findMany({ where: { isActive: true } });
  const fiveSimDb = providers.find(p => p.name === '5sim');
  if (fiveSimDb) {
    const fiveSim = new FiveSimProvider(fiveSimDb.apiKey);
    const p5 = await fiveSim.getPrices('usa', 'whatsapp');
    const usaWa = p5?.['usa']?.['whatsapp'] || {};
    for (const [op, opData] of Object.entries(usaWa as Record<string, any>)) {
      const rawCostUsd = opData.cost;
      const costTry = rawCostUsd * exchangeRate;
      const baseSellPrice = costTry * (1 + (baseMargin5sim / 100));
      const bronzeSellPrice = ECCEngine.calculateFinalPrice(costTry, baseMargin5sim, bronzeDiscount);

      console.log(`\nOperator: ${op}`);
      console.log(`  Raw Cost 5sim (USD): $${rawCostUsd}`);
      console.log(`  Cost in TRY (Cost * ${exchangeRate.toFixed(2)}): ${costTry.toFixed(2)} ₺`);
      console.log(`  Base Margin Applied: +${baseMargin5sim}%`);
      console.log(`  Calculated Retail Price (No Tier Discount): ${baseSellPrice.toFixed(2)} ₺`);
      console.log(`  Calculated Bronze User Price (Tier Discount ${bronzeDiscount}%): ${bronzeSellPrice.toFixed(2)} ₺`);
    }
  }
}

main().catch(console.error).finally(() => prisma.$disconnect());
