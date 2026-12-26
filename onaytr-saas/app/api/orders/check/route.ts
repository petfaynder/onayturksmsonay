import { NextResponse } from 'next/server';
import prisma from '@/lib/db';
import { FiveSimProvider } from '@/lib/providers/5sim';
import { HeroSmsProvider } from '@/lib/providers/herosms';
import { OrderStatus } from '@prisma/client';
import { getSystemSetting } from '@/lib/settings';
import { sendSmsNotification } from '@/lib/telegram';
import { processReferralCommission } from '@/lib/referral';
import { updateUserTierAndSpend } from '@/lib/tiers';
import { validateSafeExternalWebhookUrl } from '@/lib/safeUrl';
import { auth } from '@/auth';

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const orderId = searchParams.get('orderId');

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

    const session = await auth();
    if (session?.user?.email) {
      if (order.user.email.toLowerCase() !== session.user.email.trim().toLowerCase()) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }
    } else {
      const internalKey = req.headers.get('x-internal-key');
      const expectedSecret = process.env.NEXTAUTH_SECRET || process.env.AUTH_SECRET || '';
      if (!expectedSecret || !internalKey || internalKey !== expectedSecret) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
      }
    }

    if (order.status !== OrderStatus.PENDING) {
      return NextResponse.json({
        status: order.status,
        smsCode: order.smsCode
      });
    }

    const now = new Date();

    // 2. Auto-expiry check (atomic conditional transitions to prevent double-refund or double-commission)
    if (now > order.expiresAt) {
      if (!order.smsCode) {
        const refunded = await prisma.$transaction(async (tx) => {
          const claimed = await tx.order.updateMany({
            where: { id: order.id, status: OrderStatus.PENDING, smsCode: null },
            data: { status: OrderStatus.CANCELLED }
          });
          if (claimed.count === 0) return false;

          await tx.user.update({
            where: { id: order.userId },
            data: { balance: { increment: order.sellPrice } }
          });
          await tx.transaction.create({
            data: {
              userId: order.userId,
              amount: order.sellPrice,
              type: 'REFUND',
              description: `İade (Zaman Aşımı): ${order.serviceCode} (${order.countryCode})`,
              referenceId: order.id
            }
          });
          return true;
        });

        if (refunded) {
          try {
            if (order.provider.name === 'herosms') {
              const heroSms = new HeroSmsProvider(order.provider.apiKey);
              await heroSms.cancelOrder(order.providerOrderId);
            } else {
              const fiveSim = new FiveSimProvider(order.provider.apiKey);
              await fiveSim.cancelOrder(order.providerOrderId);
            }
          } catch (e) {
            console.error('Provider auto-cancel call failed on timeout:', e);
          }
        }

        const latest = await prisma.order.findUnique({ where: { id: order.id }, select: { status: true, smsCode: true } });
        return NextResponse.json({
          status: latest?.status ?? OrderStatus.CANCELLED,
          smsCode: latest?.smsCode ?? null
        });
      } else {
        const claimed = await prisma.order.updateMany({
          where: { id: order.id, status: OrderStatus.PENDING },
          data: { status: OrderStatus.COMPLETED }
        });

        if (claimed.count > 0) {
          try {
            if (order.provider.name === 'herosms') {
              const heroSms = new HeroSmsProvider(order.provider.apiKey);
              await heroSms.finishOrder(order.providerOrderId);
            } else {
              const fiveSim = new FiveSimProvider(order.provider.apiKey);
              await fiveSim.finishOrder(order.providerOrderId);
            }
          } catch (e) {
            console.error('Provider auto-finish call failed on timeout:', e);
          }

          await updateUserTierAndSpend(order.userId, order.sellPrice);
          try {
            await processReferralCommission(order.userId, order.id, order.sellPrice);
          } catch (refErr) {
            console.error('Referral commission error in auto-expiry COMPLETED:', refErr);
          }
        }

        return NextResponse.json({
          status: OrderStatus.COMPLETED,
          smsCode: order.smsCode
        });
      }
    }

    // 3. Fetch live status from Provider
    let checkResponse: { status: string; smsCode: string | null } = { status: 'PENDING', smsCode: null };

    try {
      if (order.type === 'RENT' && order.provider.name === 'herosms') {
        const heroSms = new HeroSmsProvider(order.provider.apiKey);
        const rentStatus = await heroSms.getRentStatus(order.providerOrderId);

        const mappedStatus =
          rentStatus.status === 'finish'
            ? 'CANCELLED'
            : rentStatus.status === 'cancel'
              ? 'CANCELLED'
              : 'PENDING';

        const smsMessages = rentStatus.smsMessages.map((msg: any) => ({
          text: msg.text || msg.message || '',
          sender: msg.phoneFrom || msg.sender || 'SMS',
          code: (msg.text || msg.message || '').match(/\d{4,8}/)?.[0] || '',
          date: msg.date || new Date().toISOString()
        }));

        checkResponse = {
          status: smsMessages.length > 0 ? 'RECEIVED' : mappedStatus,
          smsCode: smsMessages.length > 0 ? JSON.stringify(smsMessages) : order.smsCode
        };
      } else if (order.provider.name === 'herosms') {
        const heroSms = new HeroSmsProvider(order.provider.apiKey);
        const res = await heroSms.checkOrder(order.providerOrderId);
        checkResponse = {
          status: res.status === 'RECEIVED' ? 'RECEIVED' : res.status === 'CANCELED' ? 'CANCELLED' : 'PENDING',
          smsCode: res.smsCode
        };
      } else {
        const fiveSim = new FiveSimProvider(order.provider.apiKey);
        const res = await fiveSim.checkOrder(order.providerOrderId);

        const hasSms = Array.isArray(res.sms) && res.sms.length > 0;
        const latestSmsCode = hasSms ? res.sms[res.sms.length - 1].code : null;
        checkResponse = {
          status: hasSms || res.status === 'RECEIVED' ? 'RECEIVED' : res.status === 'CANCELLED' || res.status === 'TIMEOUT' || res.status === 'BANNED' ? 'CANCELLED' : 'PENDING',
          smsCode: latestSmsCode
        };
      }
    } catch (err: any) {
      console.warn('Failed to check order status on provider API:', err.message);
      return NextResponse.json({
        status: order.status,
        smsCode: order.smsCode
      });
    }

    if (checkResponse.status === 'RECEIVED' && checkResponse.smsCode) {
      const newSmsCode = checkResponse.smsCode;
      if (newSmsCode !== order.smsCode) {
        await prisma.order.update({
          where: { id: order.id },
          data: { smsCode: newSmsCode }
        });

        try {
          const userForWebhook = await prisma.user.findUnique({
            where: { id: order.userId },
            select: { telegramChatId: true, webhookUrl: true }
          });

          if (userForWebhook?.webhookUrl) {
            const safeWebhook = await validateSafeExternalWebhookUrl(userForWebhook.webhookUrl);
            if (safeWebhook.ok) {
              fetch(userForWebhook.webhookUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  orderId: order.id,
                  phoneNumber: order.phoneNumber,
                  smsCode: newSmsCode,
                  serviceCode: order.serviceCode,
                  countryCode: order.countryCode,
                  status: 'RECEIVED'
                }),
                signal: AbortSignal.timeout(5000)
              }).catch((err: any) => {
                console.error('Webhook notification delivery failed:', err.message);
              });
            }
          }

          const botToken = await getSystemSetting('TELEGRAM_BOT_TOKEN');
          if (botToken && userForWebhook?.telegramChatId) {
            sendSmsNotification(botToken, userForWebhook.telegramChatId, order.phoneNumber, newSmsCode, order.serviceCode);
          }
        } catch (e) {
          console.error('Notifications trigger error:', e);
        }
      }

      return NextResponse.json({
        status: OrderStatus.PENDING,
        smsCode: newSmsCode
      });
    }

    if (checkResponse.status === 'CANCELLED') {
      if (!order.smsCode) {
        await prisma.$transaction(async (tx) => {
          const claimed = await tx.order.updateMany({
            where: { id: order.id, status: OrderStatus.PENDING, smsCode: null },
            data: { status: OrderStatus.CANCELLED }
          });
          if (claimed.count === 0) return;

          await tx.user.update({
            where: { id: order.userId },
            data: { balance: { increment: order.sellPrice } }
          });
          await tx.transaction.create({
            data: {
              userId: order.userId,
              amount: order.sellPrice,
              type: 'REFUND',
              description: `İptal İadesi (Sağlayıcı İptali): ${order.serviceCode} (${order.countryCode})`,
              referenceId: order.id
            }
          });
        });

        const latest = await prisma.order.findUnique({ where: { id: order.id }, select: { status: true, smsCode: true } });
        return NextResponse.json({
          status: latest?.status ?? OrderStatus.CANCELLED,
          smsCode: latest?.smsCode ?? null
        });
      } else {
        const claimed = await prisma.order.updateMany({
          where: { id: order.id, status: OrderStatus.PENDING },
          data: { status: OrderStatus.COMPLETED }
        });
        if (claimed.count > 0) {
          await updateUserTierAndSpend(order.userId, order.sellPrice);
          await processReferralCommission(order.userId, order.id, order.sellPrice);
        }
        return NextResponse.json({
          status: OrderStatus.COMPLETED,
          smsCode: order.smsCode
        });
      }
    }

    return NextResponse.json({
      status: order.status,
      smsCode: order.smsCode
    });
  } catch (error: any) {
    console.error('Check API Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
