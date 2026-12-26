import prisma from '@/lib/db';
import crypto from 'crypto';
import { completePaymentIntent } from '@/lib/payment-service';

export async function POST(req: Request) {
  try {
    const formData = await req.formData();

    const merchant_oid = formData.get('merchant_oid') as string;
    const status = formData.get('status') as string;
    const total_amount = formData.get('total_amount') as string;
    const hash = formData.get('hash') as string;

    if (!merchant_oid || !status || !total_amount || !hash) {
      return new Response('PAYTR: Missing parameters', { status: 400 });
    }

    const settings = await prisma.systemSetting.findMany({
      where: { key: { in: ['PAYTR_MERCHANT_KEY', 'PAYTR_MERCHANT_SALT'] } }
    });

    const config = settings.reduce((acc, s) => {
      acc[s.key] = s.value?.trim() || '';
      return acc;
    }, {} as Record<string, string>);

    if (!config.PAYTR_MERCHANT_KEY || !config.PAYTR_MERCHANT_SALT) {
      return new Response('PAYTR: Config missing', { status: 500 });
    }

    const hash_str = merchant_oid + config.PAYTR_MERCHANT_SALT + status + total_amount;
    const expected_hash = crypto
      .createHmac('sha256', config.PAYTR_MERCHANT_KEY)
      .update(hash_str)
      .digest('base64');

    const receivedBuf = Buffer.from(hash);
    const expectedBuf = Buffer.from(expected_hash);
    if (receivedBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(receivedBuf, expectedBuf)) {
      return new Response('PAYTR: Invalid signature', { status: 400 });
    }

    if (status === 'success') {
      const paidTry = parseFloat(total_amount) / 100;
      const settled = await completePaymentIntent({
        merchantOrderId: merchant_oid,
        verifiedPaidAmountTry: paidTry,
        providerLabel: 'PayTR',
      });
      if (!settled.ok) {
        return new Response(`PAYTR: ${settled.error || 'Settlement failed'}`, { status: 400 });
      }
    } else {
      await prisma.paymentIntent.updateMany({
        where: { merchantOrderId: merchant_oid, status: 'PENDING' },
        data: { status: 'FAILED' },
      });
    }

    return new Response('OK');
  } catch (error) {
    console.error('[PayTR Callback Error]:', error);
    return new Response('PAYTR: Internal Server Error', { status: 500 });
  }
}
