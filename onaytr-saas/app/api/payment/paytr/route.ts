import { NextResponse } from 'next/server';
import prisma from '@/lib/db';
import { auth } from '@/auth';
import crypto from 'crypto';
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
      provider: 'PAYTR',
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
      where: { key: { in: ['PAYTR_MERCHANT_ID', 'PAYTR_MERCHANT_KEY', 'PAYTR_MERCHANT_SALT', 'PAYTR_TEST_MODE'] } }
    });

    const config = settings.reduce((acc, s) => {
      acc[s.key] = s.value?.trim() || '';
      return acc;
    }, {} as Record<string, string>);

    if (!config.PAYTR_MERCHANT_ID || !config.PAYTR_MERCHANT_KEY || !config.PAYTR_MERCHANT_SALT) {
      return NextResponse.json({ error: 'PayTR ödeme yöntemi şu anda aktif değil.' }, { status: 503 });
    }

    // Strictly alphanumeric merchant_oid (PayTR rejects underscores & hyphens)
    const merchant_oid = prepared.intent.merchantOrderId;
    const payableAmount = prepared.intent.payableAmount;
    const payment_amount = Math.round(payableAmount * 100).toString();

    const user_ip = (req.headers.get('x-forwarded-for') || req.headers.get('x-real-ip') || '127.0.0.1')
      .split(',')[0]
      .trim();
    const email = prepared.user.email;
    const user_name = 'OnayTR Kullanici';
    const user_address = 'OnayTR Dijital Hizmetler';
    const user_phone = '05555555555';

    const user_basket = Buffer.from(
      JSON.stringify([['OnayTR Bakiye Yukleme', payableAmount.toFixed(2), 1]])
    ).toString('base64');

    const siteBase = (await getSiteBaseUrl()).replace(/\/$/, '');
    const merchant_ok_url = `${siteBase}/balance?status=success`;
    const merchant_fail_url = `${siteBase}/balance?status=fail`;

    const debug_on = '0';
    const no_installment = '1';
    const max_installment = '0';
    const currency = 'TL';
    const test_mode = config.PAYTR_TEST_MODE === '1' ? '1' : '0';

    const hash_str =
      config.PAYTR_MERCHANT_ID +
      user_ip +
      merchant_oid +
      email +
      payment_amount +
      user_basket +
      no_installment +
      max_installment +
      currency +
      test_mode;
    const paytr_token = crypto
      .createHmac('sha256', config.PAYTR_MERCHANT_KEY)
      .update(hash_str + config.PAYTR_MERCHANT_SALT)
      .digest('base64');

    const formData = new URLSearchParams();
    formData.append('merchant_id', config.PAYTR_MERCHANT_ID);
    formData.append('user_ip', user_ip);
    formData.append('merchant_oid', merchant_oid);
    formData.append('email', email);
    formData.append('payment_amount', payment_amount);
    formData.append('paytr_token', paytr_token);
    formData.append('user_basket', user_basket);
    formData.append('debug_on', debug_on);
    formData.append('no_installment', no_installment);
    formData.append('max_installment', max_installment);
    formData.append('user_name', user_name);
    formData.append('user_address', user_address);
    formData.append('user_phone', user_phone);
    formData.append('merchant_ok_url', merchant_ok_url);
    formData.append('merchant_fail_url', merchant_fail_url);
    formData.append('timeout_limit', '30');
    formData.append('currency', currency);
    formData.append('test_mode', test_mode);

    const response = await fetch('https://www.paytr.com/odeme/api/get-token', {
      method: 'POST',
      body: formData,
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded'
      }
    });

    const result = await response.json();

    if (result.status === 'success') {
      return NextResponse.json({ token: result.token, merchantOrderId: merchant_oid });
    } else {
      console.error('PayTR Token Error:', result.reason);
      return NextResponse.json({ error: `PayTR Hatası: ${result.reason}` }, { status: 502 });
    }
  } catch (error: any) {
    console.error('PayTR Initiation Error:', error);
    return NextResponse.json({ error: 'Ödeme başlatılamadı.' }, { status: 500 });
  }
}
