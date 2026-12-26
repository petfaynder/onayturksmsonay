import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import prisma from "@/lib/db";
import { validateCouponForDeposit } from "@/lib/payment-service";

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.email) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { code, amount } = await req.json();
    const numericAmount = Number(amount);
    if (!code || typeof code !== "string" || !Number.isFinite(numericAmount) || numericAmount <= 0) {
      return NextResponse.json({ error: "Eksik veya geçersiz parametre" }, { status: 400 });
    }

    const user = await prisma.user.findUnique({
      where: { email: session.user.email.trim().toLowerCase() },
      select: { id: true, isBanned: true },
    });
    if (!user) return NextResponse.json({ error: "Kullanıcı bulunamadı" }, { status: 404 });
    if (user.isBanned) return NextResponse.json({ error: "Hesabınız askıya alınmıştır" }, { status: 403 });

    const res = await validateCouponForDeposit({
      code,
      amount: +numericAmount.toFixed(2),
      userId: user.id,
    });

    if (!res.ok) {
      return NextResponse.json({ error: res.error }, { status: 400 });
    }

    return NextResponse.json({
      valid: true,
      discount: res.discount,
      finalAmount: res.finalAmount,
      couponId: res.couponId,
      message: res.message,
    });
  } catch {
    return NextResponse.json({ error: "Kupon doğrulanamadı" }, { status: 500 });
  }
}
