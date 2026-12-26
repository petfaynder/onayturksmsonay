import { NextResponse } from 'next/server';
import prisma from '@/lib/db';
import { auth } from '@/auth';
import { Shopier } from 'shopier-api';
import { createDepositPaymentIntent } from '@/lib/payment-service';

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
      provider: 'SHOPIER',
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

    const settings = await prisma.systemSetting.findMany({
      where: { key: { in: ['SHOPIER_API_KEY', 'SHOPIER_API_SECRET'] } }
    });

    const config = settings.reduce((acc, s) => {
      acc[s.key] = s.value?.trim() || '';
      return acc;
    }, {} as Record<string, string>);

    if (!config.SHOPIER_API_KEY || !config.SHOPIER_API_SECRET) {
      return NextResponse.json({ error: 'Shopier ödeme yöntemi şu anda aktif değil.' }, { status: 503 });
    }

    const order_id = prepared.intent.merchantOrderId;
    const shopier = new Shopier(config.SHOPIER_API_KEY, config.SHOPIER_API_SECRET);

    shopier.setBuyer({
      buyer_id_nr: prepared.user.id,
      platform_order_id: order_id,
      product_name: 'OnayTR Bakiye Yukleme',
      buyer_name: 'OnayTR',
      buyer_surname: 'Kullanici',
      buyer_email: prepared.user.email,
      buyer_phone: '05555555555'
    });

    shopier.setOrderBilling({
      billing_address: 'OnayTR Dijital Hizmetler',
      billing_city: 'Istanbul',
      billing_country: 'Türkiye',
      billing_postcode: '34000'
    });

    shopier.setOrderShipping({
      shipping_address: 'OnayTR Dijital Hizmetler',
      shipping_city: 'Istanbul',
      shipping_country: 'Türkiye',
      shipping_postcode: '34000'
    });

    const paymentPageHtml = shopier.generatePaymentHTML(prepared.intent.payableAmount);

    return NextResponse.json({ html: paymentPageHtml, merchantOrderId: order_id });
  } catch (error: any) {
    console.error('Shopier Initiation Error:', error);
    return NextResponse.json({ error: 'Ödeme başlatılamadı.' }, { status: 500 });
  }
}
