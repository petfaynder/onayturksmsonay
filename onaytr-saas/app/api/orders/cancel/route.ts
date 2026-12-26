import { NextResponse } from 'next/server';
import prisma from '@/lib/db';
import { FiveSimProvider } from '@/lib/providers/5sim';
import { HeroSmsProvider } from '@/lib/providers/herosms';
import { OrderStatus, TransactionType } from '@prisma/client';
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
      return NextResponse.json({ error: 'Yalnızca bekleyen siparişler iptal edilebilir.' }, { status: 400 });
    }

    if (order.type === 'RENT') {
      return NextResponse.json(
        { error: 'Süreli kiralık numaralar anlık iptal kapsamı dışındadır. Destek talebi oluşturabilirsiniz.' },
        { status: 400 }
      );
    }

    // SECURITY: Never allow cancelling/refunding an order once an SMS code has been delivered
    if (order.smsCode && order.smsCode.trim().length > 0) {
      return NextResponse.json(
        { error: 'SMS doğrulama kodu ulaşmış siparişler iptal edilemez.' },
        { status: 400 }
      );
    }

    // Enforce 3-minute cancellation rule (provider SLA)
    const elapsedMs = Date.now() - new Date(order.createdAt).getTime();
    const threeMinutesMs = 3 * 60 * 1000;
    if (elapsedMs < threeMinutesMs) {
      const remainingSeconds = Math.ceil((threeMinutesMs - elapsedMs) / 1000);
      const remainingMin = Math.floor(remainingSeconds / 60);
      const remainingSec = remainingSeconds % 60;
      return NextResponse.json(
        {
          error: `Bu numarayı iptal etmek için satın alma işleminden sonra en az 3 dakika geçmesi gerekmektedir. Kalan süre: ${remainingMin}:${remainingSec < 10 ? '0' : ''}${remainingSec}`
        },
        { status: 400 }
      );
    }

    // Call provider to cancel (best-effort)
    try {
      if (order.provider.name === 'herosms') {
        const heroSms = new HeroSmsProvider(order.provider.apiKey);
        await heroSms.cancelOrder(order.providerOrderId);
      } else {
        const fiveSim = new FiveSimProvider(order.provider.apiKey);
        await fiveSim.cancelOrder(order.providerOrderId);
      }
    } catch (error) {
      console.error('Provider Cancel Error:', error);
    }

    // Atomic conditional update (must still be PENDING and have no smsCode)
    let newBalance = 0;
    const refunded = await prisma.$transaction(async (tx) => {
      const updatedOrder = await tx.order.updateMany({
        where: { id: order.id, status: OrderStatus.PENDING, smsCode: null },
        data: { status: OrderStatus.CANCELLED }
      });
      if (updatedOrder.count === 0) {
        return false;
      }

      const updatedUser = await tx.user.update({
        where: { id: order.userId },
        data: { balance: { increment: order.sellPrice } }
      });
      newBalance = parseFloat(updatedUser.balance.toString());

      await tx.transaction.create({
        data: {
          userId: order.userId,
          amount: order.sellPrice,
          type: TransactionType.REFUND,
          description: `Kullanıcı İptali: ${order.serviceCode} (${order.countryCode})`,
          referenceId: order.id
        }
      });
      return true;
    });

    if (!refunded) {
      return NextResponse.json(
        { error: 'Sipariş zaten işlenmiş veya SMS kodu ulaşmış durumda.' },
        { status: 409 }
      );
    }

    return NextResponse.json({
      success: true,
      message: 'Sipariş iptal edildi ve bakiye iade edildi.',
      newBalance,
      refundAmount: order.sellPrice
    });
  } catch (error: any) {
    console.error('Cancel API Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
