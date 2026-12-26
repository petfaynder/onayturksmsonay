import { NextResponse } from 'next/server';
import prisma from '@/lib/db';
import { auth } from '@/auth';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { TransactionType } from '@prisma/client';
import { createAuditLog } from '@/lib/audit';

// UPDATE USER (Balance / Ban / Role / Password Reset / API Token)
export async function PATCH(req: Request) {
  try {
    const session = await auth();
    
    if (!session?.user?.email) {
      return NextResponse.json({ error: 'Yetkisiz erişim' }, { status: 403 });
    }

    const dbUser = await prisma.user.findUnique({
      where: { email: session.user.email }
    });

    if (!dbUser || dbUser.role !== 'ADMIN') {
      return NextResponse.json({ error: 'Yetkisiz erişim' }, { status: 403 });
    }

    const { userId, balance, isBanned, role, resetPassword, generateApiToken, autoFallback, adminNote, tierLevel } = await req.json();

    if (!userId) {
      return NextResponse.json({ error: 'Kullanıcı ID gereklidir' }, { status: 400 });
    }

    // Prepare update data
    const updateData: any = {};
    let parsedBalance: number | undefined = undefined;
    if (balance !== undefined) {
      parsedBalance = parseFloat(balance);
      if (!Number.isFinite(parsedBalance) || parsedBalance < 0) {
        return NextResponse.json({ error: 'Geçersiz bakiye değeri' }, { status: 400 });
      }
      updateData.balance = Number(parsedBalance.toFixed(2));
    }
    if (isBanned !== undefined) updateData.isBanned = isBanned;
    if (autoFallback !== undefined) updateData.autoFallback = autoFallback;
    if (adminNote !== undefined) updateData.adminNote = adminNote;
    
    if (tierLevel !== undefined) {
      if (!['BRONZE', 'SILVER', 'GOLD', 'PLATINUM'].includes(tierLevel)) {
        return NextResponse.json({ error: 'Geçersiz üyelik seviyesi' }, { status: 400 });
      }
      updateData.tierLevel = tierLevel;
    }
    
    if (role !== undefined) {
      if (!['USER', 'RESELLER', 'ADMIN'].includes(role)) {
        return NextResponse.json({ error: 'Geçersiz rol' }, { status: 400 });
      }
      updateData.role = role;
    }

    let temporaryPassword: string | undefined = undefined;
    if (resetPassword) {
      temporaryPassword = `Onay${crypto.randomBytes(6).toString('base64url').slice(0, 8)}!`;
      const salt = await bcrypt.genSalt(10);
      updateData.passwordHash = await bcrypt.hash(temporaryPassword, salt);
    }

    if (generateApiToken) {
      updateData.apiToken = crypto.randomBytes(32).toString('hex');
    }

    const updatedUser = await prisma.$transaction(async (tx) => {
      const existingTarget = await tx.user.findUnique({
        where: { id: userId },
        select: { id: true, balance: true },
      });
      if (!existingTarget) {
        throw new Error('USER_NOT_FOUND');
      }

      const u = await tx.user.update({
        where: { id: userId },
        data: updateData,
      });

      if (parsedBalance !== undefined) {
        const delta = Number((u.balance - existingTarget.balance).toFixed(2));
        if (Math.abs(delta) >= 0.01) {
          await tx.transaction.create({
            data: {
              userId,
              amount: delta,
              type: TransactionType.ADMIN_ADJUSTMENT,
              description:
                delta > 0
                  ? `Yönetici Bakiye Eklemesi (+${delta.toFixed(2)} ₺)`
                  : `Yönetici Bakiye Düşümü (${delta.toFixed(2)} ₺)`,
            },
          });
        }
      }

      return u;
    });

    // Create audit log
    const actionParts = [];
    if (isBanned !== undefined) actionParts.push(isBanned ? 'USER_BANNED' : 'USER_UNBANNED');
    if (balance !== undefined) actionParts.push('BALANCE_ADJUSTED');
    if (role !== undefined) actionParts.push('ROLE_CHANGED');
    if (resetPassword) actionParts.push('PASSWORD_RESET');
    if (generateApiToken) actionParts.push('API_TOKEN_RESET');
    if (adminNote !== undefined) actionParts.push('USER_NOTE_UPDATED');
    if (tierLevel !== undefined) actionParts.push('TIER_CHANGED');
    
    for (const action of actionParts) {
      await createAuditLog({
        adminId: dbUser.id,
        adminEmail: dbUser.email,
        action,
        targetType: 'USER',
        targetId: userId,
        details: action === 'USER_NOTE_UPDATED' ? 'Not güncellendi' : JSON.stringify({ balance, isBanned, role, tierLevel }),
      });
    }

    const { passwordHash: _omitted, twoFASecret: _omitted2fa, ...safeUser } = updatedUser;
    return NextResponse.json({
      success: true,
      user: safeUser,
      ...(temporaryPassword ? { temporaryPassword } : {}),
    });

  } catch (error) {
    console.error("Admin User Update Error:", error);
    return NextResponse.json({ error: 'Kullanıcı güncellenirken bir hata oluştu' }, { status: 500 });
  }
}
