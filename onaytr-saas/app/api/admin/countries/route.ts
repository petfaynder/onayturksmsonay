import { NextResponse } from 'next/server';
import prisma from '@/lib/db';
import { auth } from '@/auth';
import { ECCEngine } from '@/lib/ecc';

export async function PATCH(req: Request) {
  try {
    const session = await auth();
    const dbUser = await prisma.user.findUnique({ where: { email: session?.user?.email || '' } });
    if (dbUser?.role !== 'ADMIN') return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });

    const { id, ids, isActive, margin5sim, marginHerosms } = await req.json();

    const parseMargin = (margin: any) => {
      if (margin === undefined) return undefined;
      if (margin === null || margin === '') return null;
      return parseFloat(margin);
    };
    
    if (ids === 'all') {
      await prisma.country.updateMany({
        data: {
          isActive: isActive !== undefined ? isActive : undefined,
          margin5sim: parseMargin(margin5sim),
          marginHerosms: parseMargin(marginHerosms)
        }
      });
    } else if (Array.isArray(ids)) {
      await prisma.country.updateMany({
        where: { id: { in: ids } },
        data: {
          isActive: isActive !== undefined ? isActive : undefined,
          margin5sim: parseMargin(margin5sim),
          marginHerosms: parseMargin(marginHerosms)
        }
      });
    } else if (id) {
      await prisma.country.update({
        where: { id },
        data: { 
          isActive: isActive !== undefined ? isActive : undefined, 
          margin5sim: parseMargin(margin5sim),
          marginHerosms: parseMargin(marginHerosms)
        }
      });
    }
    
    ECCEngine.invalidateAllPricingCaches();
    return NextResponse.json({ success: true });
  } catch (e: any) {
    return NextResponse.json({ error: 'Failed', details: e.message }, { status: 500 });
  }
}
