import { NextResponse } from 'next/server';
import prisma from '@/lib/db';
import { FiveSimProvider } from '@/lib/providers/5sim';
import { auth } from '@/auth';
import { ECCEngine } from '@/lib/ecc';

export async function POST(req: Request) {
  try {
    const session = await auth();
    if (!session?.user?.email) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const dbUser = await prisma.user.findUnique({
      where: { email: session.user.email }
    });

    if (!dbUser || dbUser.role !== 'ADMIN') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    // 1. Ensure 5sim provider exists
    let provider = await prisma.apiProvider.findFirst({
      where: { name: '5sim' }
    });

    if (!provider) {
      // Create if it doesn't exist (assuming environment variable or default)
      provider = await prisma.apiProvider.create({
        data: {
          name: '5sim',
          apiKey: process.env.FIVESIM_API_KEY || 'YOUR_API_KEY_HERE',
          isActive: true
        }
      });
    }

    // 2. Connect to 5sim and get pricing list
    const fiveSim = new FiveSimProvider(provider.apiKey);
    const rawPrices = await fiveSim.getPrices(); 
    
    // rawPrices format: { "russia": { "whatsapp": { "any": { cost: 10, count: 100 } } } }

    const countriesSet = new Set<string>();
    const servicesSet = new Set<string>();

    for (const [country, products] of Object.entries(rawPrices as Record<string, any>)) {
      countriesSet.add(country);
      for (const [product] of Object.entries(products as Record<string, any>)) {
        servicesSet.add(product);
      }
    }

    // 3. Batch-insert new Countries & Services without 1,700 sequential roundtrips
    const countryRows = Array.from(countriesSet).map((countryCode) => ({
      providerCode: countryCode,
      name: countryCode,
      flagCode: countryCode,
      isActive: false,
    }));

    const serviceRows = Array.from(servicesSet).map((serviceCode) => ({
      providerCode: serviceCode,
      name: serviceCode,
      isActive: false,
    }));

    const [createdCountries, createdServices] = await Promise.all([
      countryRows.length > 0
        ? prisma.country.createMany({ data: countryRows, skipDuplicates: true })
        : Promise.resolve({ count: 0 }),
      serviceRows.length > 0
        ? prisma.service.createMany({ data: serviceRows, skipDuplicates: true })
        : Promise.resolve({ count: 0 }),
    ]);

    ECCEngine.invalidateAllPricingCaches();

    return NextResponse.json({
      success: true,
      message: `Senkronizasyon tamamlandı. ${countriesSet.size} ülke (${createdCountries.count} yeni), ${servicesSet.size} servis (${createdServices.count} yeni) işlendi.`,
    });

  } catch (error: any) {
    console.error('Sync Error:', error);
    return NextResponse.json({ error: 'Sync failed: ' + error.message }, { status: 500 });
  }
}
