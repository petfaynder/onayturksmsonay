import nodemailer from "nodemailer";
import { getSystemSetting } from "@/lib/settings";

export async function sendSystemEmail(params: {
  to: string;
  subject: string;
  html: string;
}): Promise<{ ok: boolean; error?: string }> {
  try {
    const [host, portStr, user, pass, fromEmail, fromName, enc] = await Promise.all([
      getSystemSetting("SMTP_HOST", process.env.SMTP_HOST || ""),
      getSystemSetting("SMTP_PORT", process.env.SMTP_PORT || "587"),
      getSystemSetting("SMTP_USER", process.env.SMTP_USER || ""),
      getSystemSetting("SMTP_PASSWORD", process.env.SMTP_PASSWORD || ""),
      getSystemSetting("SMTP_FROM_EMAIL", process.env.SMTP_FROM_EMAIL || "noreply@onaytr.com"),
      getSystemSetting("SMTP_FROM_NAME", "OnayTR SEO Otopilot"),
      getSystemSetting("SMTP_ENCRYPTION", "TLS"),
    ]);

    if (!host || !user || !pass) {
      return { ok: false, error: "SMTP ayarları yapılandırılmamış." };
    }

    const port = Number(portStr) || 587;
    const transporter = nodemailer.createTransport({
      host,
      port,
      secure: port === 465 || enc.toUpperCase() === "SSL",
      auth: { user, pass },
    });

    await transporter.sendMail({
      from: `"${fromName}" <${fromEmail}>`,
      to: params.to,
      subject: params.subject,
      html: params.html,
    });

    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}
