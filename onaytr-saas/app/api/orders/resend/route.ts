import { NextResponse } from 'next/server';
import prisma from '@/lib/db';
import { HeroSmsProvider } from '@/lib/providers/herosms';
import { OrderStatus } from '@prisma/client';
import { auth } from '@/auth';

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
      return NextResponse.json({ error: 'Order is not active' }, { status: 400 });
    }

    try {
      if (order.provider.name === 'herosms') {
        const heroSms = new HeroSmsProvider(order.provider.apiKey);
        await heroSms.resendSms(order.providerOrderId);
      }
      // 5sim keeps receiving subsequent SMS codes automatically; check route reads the latest SMS.
    } catch (e: any) {
      console.error('Provider resend SMS failed:', e.message);
      return NextResponse.json({ error: `Sağlayıcı hatası: ${e.message}` }, { status: 502 });
    }

    // SECURITY: Do NOT wipe order.smsCode to null in DB, so the system preserves proof that
    // an SMS was already delivered on this order (preventing auto-refund or cancel exploits).
    return NextResponse.json({
      success: true,
      order,
      previousCode: order.smsCode,
    });
  } catch (error: any) {
    console.error('Resend Order API Error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
