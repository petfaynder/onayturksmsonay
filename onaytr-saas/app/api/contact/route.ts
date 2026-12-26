import { NextResponse } from "next/server";
import prisma from "@/lib/db";
import { getSystemSetting } from "@/lib/settings";
import { verifyTurnstileToken } from "@/lib/turnstile";
import { sendWebhookNotification } from "@/lib/webhook";
import { sendSystemEmail } from "@/lib/notifications";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(req: Request) {
  try {
    const { name, email, message, turnstileToken } = await req.json();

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

    const cleanName = typeof name === "string" ? name.trim() : "";
    const cleanEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
    const cleanMessage = typeof message === "string" ? message.trim() : "";

    if (!cleanName || !cleanEmail || !cleanMessage) {
      return NextResponse.json({ error: "Tüm alanların doldurulması zorunludur." }, { status: 400 });
    }
    if (cleanName.length < 2 || cleanName.length > 120) {
      return NextResponse.json({ error: "Ad Soyad 2 ile 120 karakter arasında olmalıdır." }, { status: 400 });
    }
    if (!EMAIL_REGEX.test(cleanEmail)) {
      return NextResponse.json({ error: "Geçerli bir e-posta adresi giriniz." }, { status: 400 });
    }
    if (cleanMessage.length < 5 || cleanMessage.length > 4000) {
      return NextResponse.json({ error: "Mesajınız 5 ile 4000 karakter arasında olmalıdır." }, { status: 400 });
    }

    const ipAddress =
      (req.headers.get("x-forwarded-for") || req.headers.get("x-real-ip") || "").split(",")[0].trim().slice(0, 60) ||
      null;

    const saved = await prisma.contactMessage.create({
      data: {
        name: cleanName,
        email: cleanEmail,
        message: cleanMessage,
        ipAddress,
        status: "UNREAD",
      },
    });

    // Notify admin via webhook & email asynchronously
    sendWebhookNotification(
      "Yeni İletişim Formu Mesajı",
      `👤 Gönderen: ${cleanName}\n📧 E-Posta: ${cleanEmail}\n💬 Mesaj: ${cleanMessage.slice(0, 500)}`
    ).catch(() => {});

    (async () => {
      const contactDest = await getSystemSetting("CONTACT_EMAIL", "");
      if (contactDest.trim()) {
        await sendSystemEmail({
          to: contactDest.trim(),
          subject: `OnayTR İletişim Formu: ${cleanName}`,
          html: `<div style="font-family:system-ui,sans-serif;max-width:600px;padding:20px;">
            <h3>Yeni İletişim Mesajı (#${saved.id.slice(0, 8)})</h3>
            <p><strong>Gönderen:</strong> ${cleanName} (${cleanEmail})</p>
            <p style="white-space:pre-wrap;background:#f8fafc;padding:16px;border-radius:12px;">${cleanMessage.replace(/</g, "&lt;")}</p>
          </div>`,
        });
      }
    })().catch(() => {});

    return NextResponse.json({ success: true, id: saved.id });
  } catch (error) {
    console.error("Contact API error:", error);
    return NextResponse.json({ error: "Mesaj gönderilirken bir hata oluştu." }, { status: 500 });
  }
}
