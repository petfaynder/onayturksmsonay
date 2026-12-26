import crypto from "crypto";
import prisma from "@/lib/db";
import { getSystemSetting } from "@/lib/settings";
import { sendWebhookNotification } from "@/lib/webhook";
import { TransactionType } from "@prisma/client";

export type PaymentProviderKey = "PAYTR" | "SHOPIER" | "OXAPAY" | "COUPON_FREE";

export interface ConfiguredPaymentMethods {
  paytr: boolean;
  shopier: boolean;
  oxapay: boolean;
  anyConfigured: boolean;
}

export async function getConfiguredPaymentMethods(): Promise<ConfiguredPaymentMethods> {
  const [paytrId, paytrKey, paytrSalt, shopierKey, shopierSecret, oxapayKey] = await Promise.all([
    getSystemSetting("PAYTR_MERCHANT_ID", ""),
    getSystemSetting("PAYTR_MERCHANT_KEY", ""),
    getSystemSetting("PAYTR_MERCHANT_SALT", ""),
    getSystemSetting("SHOPIER_API_KEY", ""),
    getSystemSetting("SHOPIER_API_SECRET", ""),
    getSystemSetting("OXAPAY_MERCHANT_KEY", ""),
  ]);

  const paytr = Boolean(paytrId.trim() && paytrKey.trim() && paytrSalt.trim());
  const shopier = Boolean(shopierKey.trim() && shopierSecret.trim());
  const oxapay = Boolean(oxapayKey.trim());

  return {
    paytr,
    shopier,
    oxapay,
    anyConfigured: paytr || shopier || oxapay,
  };
}

/**
 * Strictly alphanumeric merchantOrderId (no underscores, no hyphens).
 * Required by PayTR (`merchant_oid` rejects `_` and `-`) and compatible with Shopier & Oxapay.
 */
export function generateAlphanumericMerchantOid(prefix: "PAYTR" | "SHOP" | "OXA" | "CPN"): string {
  const ts = Date.now().toString(36).toUpperCase();
  const rand = crypto.randomBytes(8).toString("hex").toUpperCase();
  return `${prefix}${ts}${rand}`;
}

export async function validateCouponForDeposit(params: {
  code: string;
  amount: number;
  userId: string;
}): Promise<
  | { ok: true; couponId: string; couponCode: string; discount: number; finalAmount: number; message: string }
  | { ok: false; error: string }
> {
  const normalizedCode = params.code.trim().toUpperCase();
  if (!normalizedCode) {
    return { ok: false, error: "Kupon kodu boş olamaz." };
  }

  const coupon = await prisma.coupon.findUnique({ where: { code: normalizedCode } });
  if (!coupon || !coupon.isActive) {
    return { ok: false, error: "Geçersiz kupon kodu." };
  }

  if (coupon.expiresAt && coupon.expiresAt < new Date()) {
    return { ok: false, error: "Kupon süresi dolmuş." };
  }

  if (coupon.maxUses !== null && coupon.usedCount >= coupon.maxUses) {
    return { ok: false, error: "Kupon kullanım limiti dolmuş." };
  }

  if (params.amount < coupon.minAmount) {
    return {
      ok: false,
      error: `Bu kupon minimum ${coupon.minAmount.toFixed(2)}₺ yükleme için geçerlidir.`,
    };
  }

  const alreadyUsed = await prisma.couponUsage.findFirst({
    where: { couponId: coupon.id, userId: params.userId },
  });
  if (alreadyUsed) {
    return { ok: false, error: "Bu kuponu zaten kullandınız." };
  }

  const rawDiscount =
    coupon.type === "PERCENT"
      ? params.amount * (coupon.value / 100)
      : Math.min(coupon.value, params.amount);
  const discount = +Math.min(params.amount, Math.max(0, rawDiscount)).toFixed(2);
  const finalAmount = +Math.max(0, params.amount - discount).toFixed(2);

  return {
    ok: true,
    couponId: coupon.id,
    couponCode: coupon.code,
    discount,
    finalAmount,
    message: `${coupon.type === "PERCENT" ? `%${coupon.value}` : `${coupon.value}₺`} indirim uygulandı!`,
  };
}

export async function createDepositPaymentIntent(params: {
  userEmail: string;
  rawAmount: unknown;
  couponCode?: unknown;
  provider: "PAYTR" | "SHOPIER" | "OXAPAY";
}): Promise<
  | {
      ok: true;
      instantCompleted: boolean;
      newBalance?: number;
      user: { id: string; email: string; balance: number };
      intent: {
        id: string;
        merchantOrderId: string;
        creditAmount: number;
        payableAmount: number;
        discountAmount: number;
        couponCode: string | null;
      };
    }
  | { ok: false; status: number; error: string }
> {
  const dbUser = await prisma.user.findUnique({
    where: { email: params.userEmail.trim().toLowerCase() },
  });
  if (!dbUser) {
    return { ok: false, status: 404, error: "Kullanıcı bulunamadı." };
  }
  if (dbUser.isBanned) {
    return { ok: false, status: 403, error: "Hesabınız askıya alınmıştır." };
  }

  const minDepositSetting = await getSystemSetting("MIN_DEPOSIT_LIMIT", "10");
  const minDeposit = parseFloat(minDepositSetting) || 10;

  const parsedAmount = Number(params.rawAmount);
  if (!Number.isFinite(parsedAmount) || parsedAmount < minDeposit || parsedAmount > 100_000) {
    return {
      ok: false,
      status: 400,
      error:
        parsedAmount > 100_000
          ? "Tek seferde maksimum 100.000 TL yüklenebilir."
          : `Minimum yükleme tutarı ${minDeposit} TL.`,
    };
  }

  const creditAmount = +parsedAmount.toFixed(2);
  let payableAmount = creditAmount;
  let discountAmount = 0;
  let couponId: string | null = null;
  let normalizedCouponCode: string | null = null;

  if (typeof params.couponCode === "string" && params.couponCode.trim().length > 0) {
    const couponCheck = await validateCouponForDeposit({
      code: params.couponCode,
      amount: creditAmount,
      userId: dbUser.id,
    });
    if (!couponCheck.ok) {
      return { ok: false, status: 400, error: couponCheck.error };
    }
    couponId = couponCheck.couponId;
    normalizedCouponCode = couponCheck.couponCode;
    discountAmount = couponCheck.discount;
    payableAmount = couponCheck.finalAmount;
  }

  const prefix =
    payableAmount === 0
      ? "CPN"
      : params.provider === "PAYTR"
        ? "PAYTR"
        : params.provider === "SHOPIER"
          ? "SHOP"
          : "OXA";
  const merchantOrderId = generateAlphanumericMerchantOid(prefix);

  const intent = await prisma.paymentIntent.create({
    data: {
      merchantOrderId,
      userId: dbUser.id,
      provider: payableAmount === 0 ? "COUPON_FREE" : params.provider,
      creditAmount,
      payableAmount,
      discountAmount,
      couponId,
      couponCode: normalizedCouponCode,
      status: "PENDING",
    },
  });

  if (payableAmount === 0) {
    const settled = await completePaymentIntent({
      merchantOrderId: intent.merchantOrderId,
      verifiedPaidAmountTry: 0,
      providerLabel: "Kupon",
    });
    if (!settled.ok) {
      return { ok: false, status: 400, error: settled.error || "Kupon işlenemedi." };
    }
    return {
      ok: true,
      instantCompleted: true,
      newBalance: settled.newBalance,
      user: { id: dbUser.id, email: dbUser.email, balance: settled.newBalance ?? dbUser.balance },
      intent: {
        id: intent.id,
        merchantOrderId: intent.merchantOrderId,
        creditAmount: intent.creditAmount,
        payableAmount: intent.payableAmount,
        discountAmount: intent.discountAmount,
        couponCode: intent.couponCode,
      },
    };
  }

  return {
    ok: true,
    instantCompleted: false,
    user: { id: dbUser.id, email: dbUser.email, balance: dbUser.balance },
    intent: {
      id: intent.id,
      merchantOrderId: intent.merchantOrderId,
      creditAmount: intent.creditAmount,
      payableAmount: intent.payableAmount,
      discountAmount: intent.discountAmount,
      couponCode: intent.couponCode,
    },
  };
}

export async function completePaymentIntent(params: {
  merchantOrderId: string;
  verifiedPaidAmountTry: number;
  providerLabel: string;
  allowUnderpaidPercent?: number;
}): Promise<{
  ok: boolean;
  alreadyCompleted?: boolean;
  creditedAmount?: number;
  newBalance?: number;
  error?: string;
}> {
  const intent = await prisma.paymentIntent.findUnique({
    where: { merchantOrderId: params.merchantOrderId },
  });

  if (!intent) {
    return { ok: false, error: "Ödeme kaydı bulunamadı." };
  }

  if (intent.status === "COMPLETED") {
    return { ok: true, alreadyCompleted: true };
  }

  const tolerancePct = Math.max(0, params.allowUnderpaidPercent || 0);
  const minExpected = +(intent.payableAmount * (1 - tolerancePct / 100) - 0.05).toFixed(2);
  if (!Number.isFinite(params.verifiedPaidAmountTry) || params.verifiedPaidAmountTry < minExpected) {
    console.error(
      `[PaymentIntent] Amount mismatch on ${params.merchantOrderId}: paid=${params.verifiedPaidAmountTry}, expected>=${minExpected}`
    );
    return { ok: false, error: "Ödeme tutarı doğrulaması başarısız." };
  }

  const txResult = await prisma.$transaction(async (tx) => {
    const claimed = await tx.paymentIntent.updateMany({
      where: { id: intent.id, status: "PENDING" },
      data: { status: "COMPLETED", completedAt: new Date() },
    });

    if (claimed.count === 0) {
      return { alreadyCompleted: true, creditedAmount: 0, newBalance: 0, userEmail: "" };
    }

    let couponBonusApplied = 0;
    if (intent.couponId && intent.discountAmount > 0) {
      const coupon = await tx.coupon.findUnique({ where: { id: intent.couponId } });
      const priorUsage = await tx.couponUsage.findFirst({
        where: { couponId: intent.couponId, userId: intent.userId },
      });

      const withinLimit =
        coupon &&
        coupon.isActive &&
        (!coupon.expiresAt || coupon.expiresAt >= new Date()) &&
        (coupon.maxUses === null || coupon.usedCount < coupon.maxUses) &&
        !priorUsage;

      if (withinLimit) {
        const inc =
          coupon.maxUses !== null
            ? await tx.coupon.updateMany({
                where: { id: coupon.id, usedCount: { lt: coupon.maxUses } },
                data: { usedCount: { increment: 1 } },
              })
            : await tx.coupon.updateMany({
                where: { id: coupon.id },
                data: { usedCount: { increment: 1 } },
              });

        if (inc.count > 0) {
          couponBonusApplied = intent.discountAmount;
          await tx.couponUsage.create({
            data: {
              couponId: coupon.id,
              userId: intent.userId,
              amount: couponBonusApplied,
            },
          });
        }
      }
    }

    const basePaid = intent.payableAmount > 0 ? intent.payableAmount : 0;
    const totalCredit = +(basePaid + couponBonusApplied).toFixed(2);

    if (totalCredit <= 0) {
      throw new Error("Kupon kullanım limiti dolduğu için ücretsiz yükleme uygulanamadı.");
    }

    const updatedUser = await tx.user.update({
      where: { id: intent.userId },
      data: { balance: { increment: totalCredit } },
      select: { balance: true, email: true },
    });

    if (basePaid > 0) {
      await tx.transaction.create({
        data: {
          userId: intent.userId,
          amount: basePaid,
          type: TransactionType.DEPOSIT,
          description: `${params.providerLabel} Bakiye Yükleme`,
          referenceId: intent.merchantOrderId,
        },
      });
    }

    if (couponBonusApplied > 0) {
      await tx.transaction.create({
        data: {
          userId: intent.userId,
          amount: couponBonusApplied,
          type: TransactionType.COUPON,
          description: `Kupon İndirim Hediyesi (${intent.couponCode || "KUPON"})`,
          referenceId: `${intent.merchantOrderId}_CPN`,
        },
      });
    }

    return {
      alreadyCompleted: false,
      creditedAmount: totalCredit,
      newBalance: updatedUser.balance,
      userEmail: updatedUser.email,
    };
  });

  if (txResult.alreadyCompleted) {
    return { ok: true, alreadyCompleted: true };
  }

  sendWebhookNotification(
    "Yeni Bakiye Yükleme",
    `Başarılı bakiye yüklemesi gerçekleşti.\n👤 Kullanıcı: ${txResult.userEmail || intent.userId}\n💳 Eklenen Bakiye: ${txResult.creditedAmount.toFixed(2)} ₺ (Ödenen: ${intent.payableAmount.toFixed(2)} ₺)\n📦 Yöntem: ${params.providerLabel}\n🔢 İşlem No: ${intent.merchantOrderId}`
  ).catch((err) => console.error("[PaymentIntent] Webhook error:", err));

  return {
    ok: true,
    alreadyCompleted: false,
    creditedAmount: txResult.creditedAmount,
    newBalance: txResult.newBalance,
  };
}
