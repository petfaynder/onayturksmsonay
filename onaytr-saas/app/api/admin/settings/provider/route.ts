import { NextResponse } from 'next/server';
import prisma from '@/lib/db';
import { auth } from '@/auth';
import { ECCEngine } from '@/lib/ecc';

export async function PATCH(req: Request) {
  try {
    const session = await auth();
    const dbUser = await prisma.user.findUnique({ where: { email: session?.user?.email || '' } });
    if (dbUser?.role !== 'ADMIN') return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });

    const { id, apiKey, isActive } = await req.json();
    
    await prisma.apiProvider.update({
      where: { id },
      data: { 
        apiKey,
        isActive: isActive !== undefined ? isActive : undefined
      }
    });

    ECCEngine.invalidateAllPricingCaches();

    return NextResponse.json({ success: true });
  } catch (e: any) {
    console.error('[ProviderSettings] Update failed:', e);
    return NextResponse.json({ error: 'Sağlayıcı ayarları güncellenemedi.' }, { status: 500 });
  }
}

