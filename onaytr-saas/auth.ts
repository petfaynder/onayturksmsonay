import NextAuth from 'next-auth';
import CredentialsProvider from 'next-auth/providers/credentials';
import Google from 'next-auth/providers/google';
import prisma from '@/lib/db';
import bcrypt from 'bcryptjs';
import { verifyTurnstileToken } from '@/lib/turnstile';
import { getSystemSetting } from '@/lib/settings';
import { generateReferralCode } from '@/lib/referral';
import * as OTPAuth from 'otpauth';

export const { handlers, signIn, signOut, auth } = NextAuth(async () => {
  const dbGoogleClientId = await getSystemSetting('GOOGLE_CLIENT_ID');
  const dbGoogleClientSecret = await getSystemSetting('GOOGLE_CLIENT_SECRET');

  return {
    trustHost: true,
    providers: [
      Google({
        clientId: dbGoogleClientId || process.env.GOOGLE_CLIENT_ID || 'placeholder',
        clientSecret: dbGoogleClientSecret || process.env.GOOGLE_CLIENT_SECRET || 'placeholder',
        authorization: {
          params: {
            prompt: 'consent',
            access_type: 'offline',
            response_type: 'code'
          }
        },
      }),
      CredentialsProvider({
        name: 'Credentials',
        credentials: {
          email: { label: 'E-Posta', type: 'email' },
          password: { label: 'Şifre', type: 'password' },
          turnstileToken: { label: 'Turnstile Token', type: 'text' },
          twoFACode: { label: '2FA Kodu', type: 'text' },
        },
        async authorize(credentials) {
          try {
            if (!credentials?.email || !credentials?.password) {
              return null;
            }

            const turnstileSecret = await getSystemSetting('TURNSTILE_SECRET_KEY');
            if (turnstileSecret && turnstileSecret.trim().length > 0) {
              if (!credentials.turnstileToken) {
                throw new Error('Bot doğrulaması gerekli');
              }
              const isValid = await verifyTurnstileToken(credentials.turnstileToken as string);
              if (!isValid) {
                throw new Error('Bot doğrulaması başarısız');
              }
            }

            const normalizedEmail = (credentials.email as string).trim().toLowerCase();
            const user = await prisma.user.findUnique({
              where: { email: normalizedEmail }
            });

            if (!user) {
              return null;
            }

            if (user.isBanned) {
              throw new Error('Hesabınız yasaklanmıştır');
            }

            if (!user.passwordHash) {
              throw new Error('Bu hesap Google ile oluşturulmuştur. Lütfen Google ile giriş yapın.');
            }

            const isPasswordValid = await bcrypt.compare(
              credentials.password as string,
              user.passwordHash
            );

            if (!isPasswordValid) {
              return null;
            }

            if (user.twoFAEnabled) {
              const code = credentials.twoFACode as string;
              if (!code) {
                throw new Error('2FA_REQUIRED');
              }

              if (!user.twoFASecret) {
                throw new Error('2FA yapılandırması eksik');
              }

              const totp = new OTPAuth.TOTP({
                issuer: 'OnayTR',
                label: user.email,
                algorithm: 'SHA1',
                digits: 6,
                period: 30,
                secret: OTPAuth.Secret.fromBase32(user.twoFASecret),
              });

              const delta = totp.validate({ token: code, window: 1 });
              if (delta === null) {
                throw new Error('Geçersiz 2FA kodu');
              }
            }

            return {
              id: user.id,
              email: user.email,
              role: user.role,
              tierLevel: user.tierLevel || 'BRONZE',
              balance: parseFloat(user.balance.toString()),
            };
          } catch (error) {
            console.error('[NextAuth] authorize error:', error);
            throw error;
          }
        }
      })
    ],
    callbacks: {
      async signIn({ account, profile }) {
        if (account?.provider === 'google' && profile?.email) {
          try {
            const normalizedEmail = profile.email.trim().toLowerCase();
            let dbUser = await prisma.user.findUnique({
              where: { email: normalizedEmail }
            });

            if (dbUser) {
              if (!dbUser.googleId && profile.sub) {
                await prisma.user.update({
                  where: { id: dbUser.id },
                  data: { googleId: profile.sub }
                });
              }
              if (dbUser.isBanned) {
                return false;
              }
            } else {
              const signupBonusSetting = await getSystemSetting('SIGNUP_BONUS_BALANCE', '0');
              const signupBonus = parseFloat(signupBonusSetting);
              const initialBalance = isNaN(signupBonus) || signupBonus < 0 ? 0.0 : signupBonus;

              await prisma.$transaction(async (tx) => {
                const created = await tx.user.create({
                  data: {
                    email: normalizedEmail,
                    googleId: profile.sub,
                    balance: initialBalance,
                    referralCode: generateReferralCode(),
                  }
                });
                if (initialBalance > 0) {
                  await tx.transaction.create({
                    data: {
                      userId: created.id,
                      amount: initialBalance,
                      type: 'BONUS',
                      description: 'Kayıt hediyesi bakiye',
                    }
                  });
                }
              });
            }
            return true;
          } catch (error) {
            console.error('[NextAuth] Google signIn error:', error);
            return false;
          }
        }
        return true;
      },
      async jwt({ token, user, trigger, session, account }) {
        const u = user as any;

        if (u && account?.provider === 'google') {
          const dbUser = await prisma.user.findUnique({
            where: { email: u.email!.trim().toLowerCase() }
          });
          if (dbUser) {
            token.id = dbUser.id;
            token.role = dbUser.role;
            token.tierLevel = dbUser.tierLevel || 'BRONZE';
            token.balance = parseFloat(dbUser.balance.toString());
          }
        } else if (u) {
          token.id = u.id;
          token.role = u.role;
          token.tierLevel = u.tierLevel || 'BRONZE';
          token.balance = u.balance;
        }

        if (trigger === 'update') {
          if (session?.balance !== undefined) {
            token.balance = session.balance;
          }
          if (session?.tierLevel !== undefined) {
            token.tierLevel = session.tierLevel;
          }
        }
        return token;
      },
      async session({ session, token }) {
        if (token) {
          session.user.id = token.id as string;
          (session.user as any).role = token.role;
          (session.user as any).tierLevel = token.tierLevel || 'BRONZE';
          (session.user as any).balance = token.balance;
        }
        return session;
      }
    },
    pages: {
      signIn: '/auth/login',
    },
    session: {
      strategy: 'jwt',
      maxAge: 30 * 24 * 60 * 60,
    },
    debug: process.env.NODE_ENV === 'development',
  };
});
