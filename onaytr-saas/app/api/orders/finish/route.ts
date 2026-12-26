import { NextResponse } from 'next/server';
import prisma from '@/lib/db';
import { FiveSimProvider } from '@/lib/providers/5sim';
import { HeroSmsProvider } from '@/lib/providers/herosms';
import { OrderStatus } from '@prisma/client';
import { auth } from '@/auth';
import { processReferralCommission } from '@/lib/referral';
import { updateUserTierAndSpend } from '@/lib/tiers';

export async function POST(req: Request) {
  try {
    const session = await auth();
    if (!session?.user?.email) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { orderId } = await req.json();
    if (!orderId) {
      return NextResponse.json({ error: 'orderId is required' }, { status: 400 });
    }

    const order = await prisma.order.findUnique({
      where: { id: orderId },
      include: { provider: true, user: true }
    });

    if (!order) {
      return NextResponse.json({ error: 'Order not found' }, { status: 404 });
    }

    if (order.user.email.toLowerCase() !== session.user.email.trim().toLowerCase()) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    if (order.status !== OrderStatus.PENDING) {
      return NextResponse.json({ error: 'Order is not in pending state' }, { status: 400 });
    }

    // Atomically claim PENDING -> COMPLETED so concurrent finish requests never double-count spend/referral
    const claimed = await prisma.order.updateMany({
      where: { id: orderId, status: OrderStatus.PENDING },
      data: { status: OrderStatus.COMPLETED }
    });

    if (claimed.count === 0) {
      return NextResponse.json({ error: 'Order already processed' }, { status: 409 });
    }

    try {
      if (order.provider.name === 'herosms') {
        const heroSms = new HeroSmsProvider(order.provider.apiKey);
        await heroSms.finishOrder(order.providerOrderId);
      } else {
        const fiveSim = new FiveSimProvider(order.provider.apiKey);
        await fiveSim.finishOrder(order.providerOrderId);
      }
    } catch (e: any) {
      console.error('Provider finish activation failed:', e.message);
    }

    await updateUserTierAndSpend(order.userId, order.sellPrice);

    try {
      await processReferralCommission(order.userId, order.id, order.sellPrice);
    } catch (refErr) {
      console.error('Referral commission error in finish order:', refErr);
    }

    const updatedOrder = await prisma.order.findUnique({ where: { id: orderId } });
    return NextResponse.json({ success: true, order: updatedOrder });
  } catch (error: any) {
    console.error('Finish Order API Error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
