import prisma from '@/lib/db';
import crypto from 'crypto';
import { completePaymentIntent } from '@/lib/payment-service';

export async function POST(req: Request) {
  try {
    const formData = await req.formData();

    const random_nr = formData.get('random_nr') as string;
    const platform_order_id = formData.get('platform_order_id') as string;
    const total_order_value = formData.get('total_order_value') as string;
    const currency = formData.get('currency') as string;
    const signature = formData.get('signature') as string;
    const status = ((formData.get('status') as string) || 'success').toLowerCase();

    if (!random_nr || !platform_order_id || !total_order_value || !currency || !signature) {
      return new Response('SHOPIER: Missing parameters', { status: 400 });
    }

    const setting = await prisma.systemSetting.findUnique({
      where: { key: 'SHOPIER_API_SECRET' }
    });

    const secret = setting?.value?.trim() || '';
    if (!secret) {
      return new Response('SHOPIER: Config missing', { status: 500 });
    }

    const data = random_nr + platform_order_id + total_order_value + currency;
    const receivedBuffer = Buffer.from(signature, 'base64');
    const expectedBuffer = crypto.createHmac('sha256', secret).update(data).digest();

    const isSignatureValid =
      receivedBuffer.length === expectedBuffer.length &&
      crypto.timingSafeEqual(receivedBuffer, expectedBuffer);

    if (!isSignatureValid) {
      return new Response('SHOPIER: Invalid signature', { status: 400 });
    }

    if (status === 'failed' || status === 'cancelled') {
      await prisma.paymentIntent.updateMany({
        where: { merchantOrderId: platform_order_id, status: 'PENDING' },
        data: { status: 'FAILED' },
      });
      return new Response('OK');
    }

    const paidTry = parseFloat(total_order_value);
    const settled = await completePaymentIntent({
      merchantOrderId: platform_order_id,
      verifiedPaidAmountTry: paidTry,
      providerLabel: 'Shopier',
    });

    if (!settled.ok) {
      return new Response(`SHOPIER: ${settled.error || 'Settlement failed'}`, { status: 400 });
    }

    return new Response('OK');
  } catch (error) {
    console.error('[Shopier Callback Error]:', error);
    return new Response('SHOPIER: Internal Server Error', { status: 500 });
  }
}
