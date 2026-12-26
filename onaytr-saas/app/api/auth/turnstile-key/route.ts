import { NextResponse } from 'next/server';
import { getSystemSetting } from '@/lib/settings';

// Public auth configuration endpoint — returns only public flags (never secrets)
export async function GET() {
  try {
    const [siteKey, googleClientId, googleClientSecret] = await Promise.all([
      getSystemSetting('TURNSTILE_SITE_KEY'),
      getSystemSetting('GOOGLE_CLIENT_ID', process.env.GOOGLE_CLIENT_ID || ''),
      getSystemSetting('GOOGLE_CLIENT_SECRET', process.env.GOOGLE_CLIENT_SECRET || ''),
    ]);

    const cleanGoogleId = (googleClientId || '').trim();
    const cleanGoogleSecret = (googleClientSecret || '').trim();
    const googleEnabled =
      cleanGoogleId.length > 5 &&
      cleanGoogleId !== 'placeholder' &&
      cleanGoogleSecret.length > 5 &&
      cleanGoogleSecret !== 'placeholder';

    return NextResponse.json({
      siteKey: siteKey || '',
      googleEnabled,
    });
  } catch {
    return NextResponse.json({ siteKey: '', googleEnabled: false });
  }
}
