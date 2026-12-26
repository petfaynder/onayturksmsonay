import { NextResponse } from 'next/server';
import prisma from '@/lib/db';
import crypto from 'crypto';
import { completePaymentIntent } from '@/lib/payment-service';

export async function POST(req: Request) {
  try {
    const rawBody = await req.text();
    const hmacHeader = req.headers.get('hmac');

    if (!hmacHeader) {
      return new NextResponse('Missing HMAC', { status: 400 });
    }

    const settings = await prisma.systemSetting.findUnique({
      where: { key: 'OXAPAY_MERCHANT_KEY' }
    });

    const merchantKey = settings?.value?.trim() || '';
    if (!merchantKey) {
      return new NextResponse('Oxapay not configured', { status: 500 });
    }

    const expectedHmac = crypto.createHmac('sha512', merchantKey).update(rawBody).digest('hex');
    const receivedBuf = Buffer.from(hmacHeader.toLowerCase());
    const expectedBuf = Buffer.from(expectedHmac.toLowerCase());

    if (receivedBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(receivedBuf, expectedBuf)) {
      console.error('Oxapay Webhook Hash Mismatch');
      return new NextResponse('Invalid HMAC', { status: 400 });
    }

    const data = JSON.parse(rawBody);
    const { status, orderId, amount: invoiceAmountTry, currency, payCurrency } = data;

    if (!orderId || typeof orderId !== 'string') {
      return new NextResponse('Missing orderId', { status: 400 });
    }

    if (status === 'Paid') {
      if (currency && String(currency).toUpperCase() !== 'TRY') {
        console.error(`[Oxapay] Unexpected invoice currency: ${currency}`);
        return new NextResponse('Currency mismatch', { status: 400 });
      }
      // SECURITY: Always validate data.amount (fiat TRY invoice value), NEVER data.payAmount (crypto units like SHIB/USDT/TRX)
      const verifiedInvoiceTry = parseFloat(String(invoiceAmountTry));
      const settled = await completePaymentIntent({
        merchantOrderId: orderId,
        verifiedPaidAmountTry: verifiedInvoiceTry,
        providerLabel: `Kripto (${payCurrency || 'Oxapay'})`,
        allowUnderpaidPercent: 2.5,
      });

      if (!settled.ok) {
        return new NextResponse(settled.error || 'Settlement failed', { status: 400 });
      }
    } else if (status === 'Expired' || status === 'Failed') {
      await prisma.paymentIntent.updateMany({
        where: { merchantOrderId: orderId, status: 'PENDING' },
        data: { status: 'FAILED' },
      });
    }

    return NextResponse.json({ message: 'OK' });
  } catch (error: any) {
    console.error('Oxapay Webhook Error:', error);
    return new NextResponse('Internal Error', { status: 500 });
  }
}
