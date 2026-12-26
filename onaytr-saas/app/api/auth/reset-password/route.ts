import { NextResponse } from "next/server";
import crypto from "crypto";
import bcrypt from "bcryptjs";
import prisma from "@/lib/db";
import { getSystemSetting } from "@/lib/settings";

export async function POST(req: Request) {
  try {
    const { token, password } = await req.json();

    if (!token || typeof token !== "string" || token.trim().length < 20) {
      return NextResponse.json({ error: "Geçersiz veya eksik sıfırlama anahtarı." }, { status: 400 });
    }

    if (!password || typeof password !== "string" || password.length < 6) {
      return NextResponse.json({ error: "Yeni şifreniz en az 6 karakter olmalıdır." }, { status: 400 });
    }

    const pwdStrengthCheckSetting = await getSystemSetting("PASSWORD_STRENGTH_CHECK", "false");
    if (pwdStrengthCheckSetting === "true") {
      const strongPasswordRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&._-]).{8,}$/;
      if (!strongPasswordRegex.test(password)) {
        return NextResponse.json(
          {
            error:
              "Şifreniz en az 8 karakter olmalı; en az bir büyük harf, bir küçük harf, bir rakam ve bir özel karakter içermelidir.",
          },
          { status: 400 }
        );
      }
    }

    const tokenHash = crypto.createHash("sha256").update(token.trim()).digest("hex");
    const resetRecord = await prisma.passwordResetToken.findUnique({
      where: { tokenHash },
      include: { user: { select: { id: true, isBanned: true } } },
    });

    if (!resetRecord || resetRecord.usedAt !== null || resetRecord.expiresAt < new Date()) {
      return NextResponse.json(
        { error: "Şifre sıfırlama bağlantısı geçersiz veya süresi dolmuş. Lütfen yeni bir bağlantı talep edin." },
        { status: 400 }
      );
    }

    if (resetRecord.user.isBanned) {
      return NextResponse.json({ error: "Hesabınız askıya alınmıştır." }, { status: 403 });
    }

    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(password, salt);

    const updated = await prisma.$transaction(async (tx) => {
      const claimed = await tx.passwordResetToken.updateMany({
        where: { id: resetRecord.id, usedAt: null },
        data: { usedAt: new Date() },
      });
      if (claimed.count === 0) return false;

      await tx.user.update({
        where: { id: resetRecord.userId },
        data: { passwordHash },
      });
      return true;
    });

    if (!updated) {
      return NextResponse.json({ error: "Bu sıfırlama bağlantısı zaten kullanılmış." }, { status: 400 });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Reset password API error:", error);
    return NextResponse.json({ error: "Şifre güncellenirken bir hata oluştu." }, { status: 500 });
  }
}
