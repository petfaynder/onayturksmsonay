import { NextResponse } from 'next/server';
import prisma from '@/lib/db';
import { auth } from '@/auth';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { validateSafeExternalWebhookUrl } from '@/lib/safeUrl';
import { getSystemSetting } from '@/lib/settings';

export async function PATCH(req: Request) {
  try {
    const session = await auth();
    if (!session?.user?.email) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const normalizedEmail = session.user.email.trim().toLowerCase();
    const existingUser = await prisma.user.findUnique({
      where: { email: normalizedEmail },
    });
    if (!existingUser) {
      return NextResponse.json({ error: 'Kullanıcı bulunamadı.' }, { status: 404 });
    }

    const body = await req.json();
    const { autoFallback, webhookUrl, generateApiToken, currentPassword, newPassword } = body;

    const updateData: any = {};

    if (autoFallback !== undefined) {
      if (typeof autoFallback !== 'boolean') {
        return NextResponse.json({ error: 'Geçersiz ayar değeri.' }, { status: 400 });
      }
      updateData.autoFallback = autoFallback;
    }

    if (webhookUrl !== undefined) {
      if (webhookUrl !== null && webhookUrl !== '') {
        const check = await validateSafeExternalWebhookUrl(String(webhookUrl));
        if (!check.ok) {
          return NextResponse.json({ error: check.error || 'Geçersiz Webhook URL.' }, { status: 400 });
        }
      }
      updateData.webhookUrl = webhookUrl || null;
    }

    if (generateApiToken === true) {
      updateData.apiToken = crypto.randomBytes(32).toString('hex');
    }

    if (newPassword !== undefined) {
      if (typeof newPassword !== 'string' || newPassword.length < 6) {
        return NextResponse.json({ error: 'Yeni şifreniz en az 6 karakter olmalıdır.' }, { status: 400 });
      }

      if (existingUser.passwordHash) {
        if (!currentPassword || typeof currentPassword !== 'string') {
          return NextResponse.json({ error: 'Mevcut şifrenizi giriniz.' }, { status: 400 });
        }
        const matches = await bcrypt.compare(currentPassword, existingUser.passwordHash);
        if (!matches) {
          return NextResponse.json({ error: 'Mevcut şifreniz hatalı.' }, { status: 400 });
        }
      }

      const pwdStrengthCheckSetting = await getSystemSetting('PASSWORD_STRENGTH_CHECK', 'false');
      if (pwdStrengthCheckSetting === 'true') {
        const strongPasswordRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&._-]).{8,}$/;
        if (!strongPasswordRegex.test(newPassword)) {
          return NextResponse.json(
            {
              error:
                'Yeni şifreniz en az 8 karakter olmalı; en az bir büyük harf, bir küçük harf, bir rakam ve bir özel karakter içermelidir.',
            },
            { status: 400 }
          );
        }
      }

      const salt = await bcrypt.genSalt(10);
      updateData.passwordHash = await bcrypt.hash(newPassword, salt);
    }

    const updatedUser = await prisma.user.update({
      where: { id: existingUser.id },
      data: updateData,
    });

    return NextResponse.json({
      success: true,
      autoFallback: updatedUser.autoFallback,
      webhookUrl: updatedUser.webhookUrl,
      apiToken: updatedUser.apiToken,
    });
  } catch (error: any) {
    console.error('Settings API Error:', error);
    return NextResponse.json({ error: 'Ayarlar güncellenemedi.' }, { status: 500 });
  }
}
