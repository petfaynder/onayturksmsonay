import { NextResponse } from "next/server";
import prisma from "@/lib/db";
import bcrypt from "bcryptjs";
import { verifyTurnstileToken } from "@/lib/turnstile";
import { getSystemSetting } from "@/lib/settings";
import { generateReferralCode } from "@/lib/referral";
import { sendWebhookNotification } from "@/lib/webhook";
import { sendSystemEmail } from "@/lib/notifications";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(req: Request) {
  try {
    const { email: rawEmail, password, turnstileToken, referralCode: bodyRefCode } = await req.json();

    const turnstileSecret = await getSystemSetting("TURNSTILE_SECRET_KEY");
    if (turnstileSecret && turnstileSecret.trim().length > 0) {
      if (!turnstileToken) {
        return NextResponse.json({ error: "Bot doğrulaması gereklidir." }, { status: 400 });
      }
      const isValid = await verifyTurnstileToken(turnstileToken);
      if (!isValid) {
        return NextResponse.json({ error: "Bot doğrulaması başarısız. Lütfen tekrar deneyin." }, { status: 400 });
      }
    }

    const email = typeof rawEmail === "string" ? rawEmail.trim().toLowerCase() : "";
    if (!email || !password || typeof password !== "string") {
      return NextResponse.json({ error: "E-posta ve şifre zorunludur." }, { status: 400 });
    }
    if (!EMAIL_REGEX.test(email)) {
      return NextResponse.json({ error: "Geçerli bir e-posta adresi giriniz." }, { status: 400 });
    }
    if (password.length < 6) {
      return NextResponse.json({ error: "Şifreniz en az 6 karakter olmalıdır." }, { status: 400 });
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

    const existingUser = await prisma.user.findUnique({ where: { email } });
    if (existingUser) {
      return NextResponse.json({ error: "Bu e-posta adresi zaten kullanılıyor." }, { status: 400 });
    }

    // Resolve referral code from body OR onaytr_ref cookie
    const cookieHeader = req.headers.get("cookie") || "";
    const cookieRefMatch = cookieHeader.match(/(?:^|;\s*)onaytr_ref=([^;]+)/);
    const cookieRef = cookieRefMatch?.[1] ? decodeURIComponent(cookieRefMatch[1]).trim() : "";
    const candidateRef = (typeof bodyRefCode === "string" && bodyRefCode.trim() ? bodyRefCode.trim() : cookieRef).toUpperCase();

    let referredById: string | undefined = undefined;
    if (candidateRef) {
      const referrer = await prisma.user.findUnique({
        where: { referralCode: candidateRef },
        select: { id: true, email: true },
      });
      if (referrer && referrer.email.toLowerCase() !== email) {
        referredById = referrer.id;
      }
    }

    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(password, salt);
    const newReferralCode = generateReferralCode();

    const signupBonusSetting = await getSystemSetting("SIGNUP_BONUS_BALANCE", "0");
    const signupBonus = parseFloat(signupBonusSetting);
    const initialBalance = isNaN(signupBonus) || signupBonus < 0 ? 0.0 : signupBonus;

    const user = await prisma.$transaction(async (tx) => {
      const createdUser = await tx.user.create({
        data: { email, passwordHash, balance: initialBalance, referralCode: newReferralCode, referredById },
      });

      if (initialBalance > 0) {
        await tx.transaction.create({
          data: {
            userId: createdUser.id,
            amount: initialBalance,
            type: "BONUS",
            description: "Kayıt hediyesi bakiye",
          },
        });
      }

      return createdUser;
    });

    sendWebhookNotification(
      "Yeni Üye Kaydı",
      `Yeni kullanıcı başarıyla kaydoldu.\n📧 E-posta: ${email}\n🎁 Kayıt Hediyesi: ${initialBalance} ₺${referredById ? `\n🤝 Referans Kodu: ${candidateRef}` : ""}`
    ).catch((err) => console.error("Register Webhook error:", err));

    // Optional welcome email if enabled & SMTP configured
    (async () => {
      const welcomeActive = await getSystemSetting("EMAIL_WELCOME_ACTIVE", "false");
      if (welcomeActive === "true") {
        const siteName = await getSystemSetting("SITE_NAME", "OnayTR");
        await sendSystemEmail({
          to: email,
          subject: `${siteName} Platformuna Hoş Geldiniz!`,
          html: `<div style="font-family:system-ui,sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#0B1C30;">
            <h2 style="color:#4648d4;margin-bottom:12px;">${siteName} Hesabınız Hazır</h2>
            <p>Merhaba, <strong>${email}</strong> adresiyle hesabınız başarıyla oluşturuldu.</p>
            <p>Kullanıcı panelinize giriş yaparak 150+ ülke ve 1.500+ servis için saniyeler içinde SMS doğrulama numarası alabilirsiniz.</p>
          </div>`,
        });
      }
    })().catch(() => {});

    return NextResponse.json({ success: true, message: "Kayıt işlemi başarılı", userId: user.id }, { status: 201 });
  } catch (error: any) {
    console.error("Registration API Error:", error);
    return NextResponse.json({ error: "Kayıt sırasında bir hata oluştu." }, { status: 500 });
  }
}
