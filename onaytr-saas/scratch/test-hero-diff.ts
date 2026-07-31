import { HeroSmsProvider } from '../lib/providers/herosms';
import prisma from '../lib/db';

async function main() {
  const heroDb = await prisma.apiProvider.findFirst({ where: { name: 'herosms' } });
  if (!heroDb) return console.log("No heroDb");

  const p = new HeroSmsProvider(heroDb.apiKey);
  const prices = await p.getPrices();
  console.log("HeroSMS Prices for USA (187) wa:", JSON.stringify(prices[187]?.['wa'] || prices[187] || "NOT_FOUND"));
}

main().catch(console.error).finally(() => prisma.$disconnect());
