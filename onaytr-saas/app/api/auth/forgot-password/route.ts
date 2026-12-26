import { NextResponse } from "next/server";
import crypto from "crypto";
import prisma from "@/lib/db";
import { getSystemSetting } from "@/lib/settings";
import { verifyTurnstileToken } from "@/lib/turnstile";
import { sendSystemEmail } from "@/lib/notifications";
import { getSiteBaseUrl, getBrandName } from "@/lib/seo-utils";

export async function POST(req: Request) {
  try {
    const { email: rawEmail, turnstileToken } = await req.json();

    const turnstileSecret = await getSystemSetting("TURNSTILE_SECRET_KEY");
    if (turnstileSecret && turnstileSecret.trim().length > 0) {
      if (!turnstileToken) {
        return NextResponse.json({ error: "Bot doğrulaması gereklidir." }, { status: 400 });
      }
      const isValid = await verifyTurnstileToken(turnstileToken);
      if (!isValid) {
        return NextResponse.json({ error: "Bot doğrulaması başarısız." }, { status: 400 });
      }
    }

    const email = typeof rawEmail === "string" ? rawEmail.trim().toLowerCase() : "";
    if (!email) {
      return NextResponse.json({ error: "E-posta adresi zorunludur." }, { status: 400 });
    }

    const [smtpHost, smtpUser, smtpPass] = await Promise.all([
      getSystemSetting("SMTP_HOST", process.env.SMTP_HOST || ""),
      getSystemSetting("SMTP_USER", process.env.SMTP_USER || ""),
      getSystemSetting("SMTP_PASSWORD", process.env.SMTP_PASSWORD || ""),
    ]);

    const smtpConfigured = Boolean(smtpHost.trim() && smtpUser.trim() && smtpPass.trim());
    if (!smtpConfigured) {
      return NextResponse.json({
        success: true,
        smtpConfigured: false,
      });
    }

    const user = await prisma.user.findUnique({
      where: { email },
      select: { id: true, email: true, isBanned: true },
    });

    if (user && !user.isBanned) {
      // Purge expired or previous unused tokens for this user
      await prisma.passwordResetToken.deleteMany({
        where: { userId: user.id },
      });

      const rawToken = crypto.randomBytes(32).toString("hex");
      const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
      const expiresAt = new Date(Date.now() + 30 * 60 * 1000); // 30 minutes

      await prisma.passwordResetToken.create({
        data: {
          userId: user.id,
          tokenHash,
          expiresAt,
        },
      });

      const [baseUrl, brandName] = await Promise.all([getSiteBaseUrl(), getBrandName()]);
      const resetLink = `${baseUrl.replace(/\/$/, "")}/auth/reset-password?token=${rawToken}`;

      await sendSystemEmail({
        to: user.email,
        subject: `${brandName} — Şifre Sıfırlama Bağlantısı`,
        html: `
          <div style="font-family:system-ui,-apple-system,sans-serif;max-width:560px;margin:0 auto;padding:28px;border:1px solid #e2e8f0;border-radius:16px;color:#0B1C30;">
            <h2 style="margin:0 0 12px;color:#4648d4;">${brandName} Şifre Sıfırlama</h2>
            <p style="font-size:14px;line-height:1.6;color:#334155;">Hesabınız için bir şifre sıfırlama talebi aldık. Yeni şifrenizi belirlemek için aşağıdaki bağlantıya tıklayın (30 dakika geçerlidir):</p>
            <p style="margin:24px 0;">
              <a href="${resetLink}" style="display:inline-block;padding:12px 24px;background:#4648d4;color:#ffffff;text-decoration:none;border-radius:10px;font-weight:700;font-size:14px;">Yeni Şifremi Belirle</a>
            </p>
            <p style="font-size:12px;color:#64748b;word-break:break-all;">Bağlantı açılmazsa tarayıcınıza yapıştırın: ${resetLink}</p>
            <p style="font-size:12px;color:#94a3b8;margin-top:20px;">Bu talebi siz oluşturmadıysanız bu e-postayı güvenle yok sayabilirsiniz.</p>
          </div>
        `,
      });
    }

    // Never reveal whether the email exists (anti-enumeration)
    return NextResponse.json({ success: true, smtpConfigured: true });
  } catch (error) {
    console.error("Forgot password API error:", error);
    return NextResponse.json({ error: "İşlem sırasında bir hata oluştu." }, { status: 500 });
  }
}
