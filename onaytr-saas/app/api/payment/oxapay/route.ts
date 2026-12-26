import { NextResponse } from 'next/server';
import prisma from '@/lib/db';
import { auth } from '@/auth';
import { createDepositPaymentIntent } from '@/lib/payment-service';
import { getSiteBaseUrl } from '@/lib/seo-utils';

export async function POST(req: Request) {
  try {
    const session = await auth();
    if (!session?.user?.email) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const { amount, couponCode } = body;

    const prepared = await createDepositPaymentIntent({
      userEmail: session.user.email,
      rawAmount: amount,
      couponCode,
      provider: 'OXAPAY',
    });

    if (!prepared.ok) {
      return NextResponse.json({ error: prepared.error }, { status: prepared.status });
    }

    if (prepared.instantCompleted) {
      return NextResponse.json({
        instantCompleted: true,
        newBalance: prepared.newBalance,
        creditedAmount: prepared.intent.creditAmount,
      });
    }

    const settings = await prisma.systemSetting.findUnique({
      where: { key: 'OXAPAY_MERCHANT_KEY' }
    });

    const merchantKey = settings?.value?.trim() || '';
    if (!merchantKey) {
      return NextResponse.json({ error: 'Oxapay kripto ödeme yöntemi şu anda aktif değil.' }, { status: 503 });
    }

    const siteBase = (await getSiteBaseUrl()).replace(/\/$/, '');
    const orderId = prepared.intent.merchantOrderId;

    const payload = {
      merchant: merchantKey,
      amount: prepared.intent.payableAmount,
      currency: 'TRY',
      lifeTime: 30,
      feePaidByPayer: 1,
      underPaidCover: 2.5,
      callbackUrl: `${siteBase}/api/payment/oxapay/callback`,
      returnUrl: `${siteBase}/balance?status=success`,
      description: 'OnayTR Bakiye Yükleme',
      orderId,
      email: prepared.user.email
    };

    const response = await fetch('https://api.oxapay.com/merchants/request', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload)
    });

    const result = await response.json();

    if (result.result === 100 && result.payLink) {
      return NextResponse.json({ payLink: result.payLink, merchantOrderId: orderId });
    } else {
      console.error('Oxapay Error:', result.message);
      return NextResponse.json({ error: `Oxapay Hatası: ${result.message}` }, { status: 502 });
    }
  } catch (error: any) {
    console.error('Oxapay Initiation Error:', error);
    return NextResponse.json({ error: 'Ödeme başlatılamadı.' }, { status: 500 });
  }
}
