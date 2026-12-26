import { NextResponse } from 'next/server';
import prisma from '@/lib/db';
import { auth } from '@/auth';
import { OrderStatus, TransactionType } from '@prisma/client';
import { createAuditLog } from '@/lib/audit';
import { FiveSimProvider } from '@/lib/providers/5sim';
import { HeroSmsProvider } from '@/lib/providers/herosms';

export async function POST(req: Request) {
  try {
    const session = await auth();
    if (!session?.user?.email) {
      return NextResponse.json({ error: 'Yetkisiz erişim' }, { status: 403 });
    }

    const adminUser = await prisma.user.findUnique({
      where: { email: session.user.email },
    });

    if (!adminUser || adminUser.role !== 'ADMIN') {
      return NextResponse.json({ error: 'Yetkisiz erişim' }, { status: 403 });
    }

    const body = await req.json();
    const { orderId, reason } = body;

    if (!orderId) {
      return NextResponse.json({ error: 'Sipariş ID gereklidir.' }, { status: 400 });
    }

    const order = await prisma.order.findUnique({
      where: { id: orderId },
      include: { provider: true, user: { select: { id: true, email: true } } },
    });

    if (!order) {
      return NextResponse.json({ error: 'Sipariş bulunamadı.' }, { status: 404 });
    }

    if (order.status === OrderStatus.CANCELLED || order.status === OrderStatus.REFUNDED) {
      return NextResponse.json(
        { error: 'Bu sipariş zaten iptal edilmiş veya iade edilmiş.' },
        { status: 409 }
      );
    }

    // Best-effort provider cancellation if still PENDING
    if (order.status === OrderStatus.PENDING && order.providerOrderId && order.provider) {
      try {
        if (order.provider.name === 'herosms') {
          const hero = new HeroSmsProvider(order.provider.apiKey);
          await hero.cancelOrder(order.providerOrderId);
        } else {
          const fiveSim = new FiveSimProvider(order.provider.apiKey);
          await fiveSim.cancelOrder(order.providerOrderId);
        }
      } catch (providerErr) {
        console.warn('[AdminRefund] Provider cancel warning:', providerErr);
      }
    }

    const result = await prisma.$transaction(async (tx) => {
      const claimed = await tx.order.updateMany({
        where: {
          id: order.id,
          status: { notIn: [OrderStatus.CANCELLED, OrderStatus.REFUNDED] },
        },
        data: { status: OrderStatus.REFUNDED },
      });

      if (claimed.count === 0) {
        return null;
      }

      const updatedUser = await tx.user.update({
        where: { id: order.userId },
        data: { balance: { increment: order.sellPrice } },
      });

      await tx.transaction.create({
        data: {
          userId: order.userId,
          amount: order.sellPrice,
          type: TransactionType.REFUND,
          description: reason
            ? `Yönetici İadesi (${order.serviceCode.toUpperCase()}): ${String(reason).slice(0, 120)}`
            : `Yönetici Manuel Sipariş İadesi (${order.serviceCode.toUpperCase()} - ${order.phoneNumber})`,
          referenceId: order.id,
        },
      });

      return updatedUser;
    });

    if (!result) {
      return NextResponse.json(
        { error: 'Bu sipariş başka bir işlemle zaten iade edilmiş.' },
        { status: 409 }
      );
    }

    await createAuditLog({
      adminId: adminUser.id,
      adminEmail: adminUser.email,
      action: 'ORDER_REFUNDED',
      targetType: 'ORDER',
      targetId: order.id,
      details: JSON.stringify({
        userEmail: order.user.email,
        refundedAmount: order.sellPrice,
        previousStatus: order.status,
        reason: reason || null,
      }),
    });

    return NextResponse.json({
      success: true,
      orderId: order.id,
      refundedAmount: order.sellPrice,
      newBalance: result.balance,
    });
  } catch (error) {
    console.error('[AdminOrderRefund] Error:', error);
    return NextResponse.json({ error: 'İade işlemi sırasında hata oluştu.' }, { status: 500 });
  }
}
