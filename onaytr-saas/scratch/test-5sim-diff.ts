import { FiveSimProvider } from '../lib/providers/5sim';
import prisma from '../lib/db';

async function main() {
  const fiveSimDb = await prisma.apiProvider.findFirst({ where: { name: '5sim' } });
  if (!fiveSimDb) return console.log("No 5sim");

  const p = new FiveSimProvider(fiveSimDb.apiKey);
  
  const allPrices = await p.getPrices();
  const filteredPrices = await p.getPrices('usa', 'whatsapp');

  console.log("ALL PRICES usa.whatsapp:", JSON.stringify(allPrices?.['usa']?.['whatsapp'] || allPrices?.['usa'] || "NOT_FOUND"));
  console.log("FILTERED PRICES:", JSON.stringify(filteredPrices));
}

main().catch(console.error).finally(() => prisma.$disconnect());
