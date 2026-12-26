"use client";

import { useState } from 'react';
import { ToggleLeft, ToggleRight, Loader2, KeyRound, Eye, EyeOff, LogOut } from 'lucide-react';
import { signOut } from 'next-auth/react';
import { useToast } from '@/components/ToastProvider';
import { useLanguage } from '@/components/LanguageProvider';

export default function ProfileSettingsClient({
  initialAutoFallback,
  hasPassword = true,
}: {
  initialAutoFallback: boolean;
  hasPassword?: boolean;
}) {
  const [autoFallback, setAutoFallback] = useState(initialAutoFallback);
  const [isUpdating, setIsUpdating] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [isChangingPwd, setIsChangingPwd] = useState(false);

  const { showToast } = useToast();
  const { language } = useLanguage();

  const handleToggle = async () => {
    setIsUpdating(true);
    const newValue = !autoFallback;
    try {
      const res = await fetch('/api/user/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ autoFallback: newValue })
      });

      if (res.ok) {
        setAutoFallback(newValue);
        showToast(
          newValue 
            ? (language === 'tr' ? 'Akıllı alternatif geçiş kilidi aktif!' : language === 'az' ? 'Ağıllı alternativ keçid kilidi aktivdir!' : 'Smart alternative route lock active!')
            : (language === 'tr' ? 'Alternatif geçiş devredışı bırakıldı.' : language === 'az' ? 'Alternativ keçid deaktiv edildi.' : 'Alternative route lock deactivated.'),
          "success"
        );
      } else {
        showToast(language === 'tr' ? 'Ayarlar güncellenirken hata oluştu.' : language === 'az' ? 'Parametrlər yenilənərkən xəta baş verdi.' : 'Error updating settings.', "error");
      }
    } catch (e) {
      showToast(language === 'tr' ? 'Bağlantı hatası.' : language === 'az' ? 'Bağlantı xətası.' : 'Connection error.', "error");
    } finally {
      setIsUpdating(false);
    }
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 6) {
      showToast(language === 'tr' ? 'Yeni şifre en az 6 karakter olmalıdır.' : 'New password must be at least 6 characters.', 'error');
      return;
    }
    if (newPassword !== confirmPassword) {
      showToast(language === 'tr' ? 'Yeni şifreler eşleşmiyor.' : 'Passwords do not match.', 'error');
      return;
    }

    setIsChangingPwd(true);
    try {
      const res = await fetch('/api/user/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || (language === 'tr' ? 'Şifre güncellenemedi.' : 'Password update failed.'), 'error');
        return;
      }
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      showToast(language === 'tr' ? 'Şifreniz başarıyla güncellendi!' : 'Password updated successfully!', 'success');
    } catch {
      showToast(language === 'tr' ? 'Bağlantı hatası.' : 'Connection error.', 'error');
    } finally {
      setIsChangingPwd(false);
    }
  };

  return (
    <div className="space-y-6 mt-6">
      <div className="p-6 border border-white/60 dark:border-[#30363D] relative overflow-hidden bg-white/60 dark:bg-[#161B22]/90 shadow-sm rounded-3xl flex items-center justify-between gap-4">
        <div className="flex-1 text-left">
          <div className="flex items-center gap-2">
            <h3 className="font-extrabold text-slate-800 dark:text-[#E6EDF3] text-base display-font">
              {language === 'tr' ? 'Akıllı Alternatif Hat Kilidi' : language === 'az' ? 'Ağıllı Alternativ Xətt Kilidi' : 'Smart Alternative Route Lock'}
            </h3>
            <span className="text-[9px] font-black text-white bg-gradient-to-r from-teal-500 to-teal-400 px-2 py-0.5 rounded-full shadow-xs">
              {language === 'tr' ? 'ÖNERİLEN' : language === 'az' ? 'TÖVSİYƏ OLUNAN' : 'RECOMMENDED'}
            </span>
          </div>
          <p className="text-slate-500 dark:text-[#8B949E] text-xs mt-1.5 leading-relaxed font-medium">
            {language === 'tr' ? 'Satın alma sırasında tercih ettiğiniz hat yoğun veya stoksuz olduğunda; sistem bakiyeniz dahilindeki en yakın fiyatlı alternatif hattan numarayı otomatik tahsis eder. Devredışı bırakırsanız, daha pahalı yedek hatlar için onayınız istenir.' : language === 'az' ? 'Satın alma zamanı üstünlük verdiyiniz xətt sıx və ya stoksuz olduqda; sistem balansınız daxilindəki ən yaxın qiymətli alternativ xətdən nömrəni avtomatik təyin edir. Deaktiv etsəniz, daha bahalı ehtiyat xətlər üçün təsdiqiniz istəniləcək.' : 'If your preferred route is busy or out of stock during purchase, the system automatically allocates the number from the closest-priced alternative route within your balance.'}
          </p>
        </div>

        <button
          onClick={handleToggle}
          disabled={isUpdating}
          className="shrink-0 p-1 rounded-full text-teal-600 dark:text-teal-400 hover:text-teal-500 transition-colors disabled:opacity-50"
          title={language === 'tr' ? 'Seçeneği Değiştir' : language === 'az' ? 'Seçimi Dəyiş' : 'Change Option'}
        >
          {isUpdating ? (
            <Loader2 className="h-9 w-9 animate-spin text-teal-600/70" />
          ) : autoFallback ? (
            <ToggleRight className="h-10 w-10 text-teal-600 dark:text-teal-400 cursor-pointer" />
          ) : (
            <ToggleLeft className="h-10 w-10 text-slate-400 dark:text-slate-600 cursor-pointer" />
          )}
        </button>
      </div>

      {/* Password Change Section */}
      <form
        onSubmit={handlePasswordChange}
        className="p-6 border border-white/60 dark:border-[#30363D] bg-white/60 dark:bg-[#161B22]/90 shadow-sm rounded-3xl space-y-4 text-left"
      >
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-[#30363D] pb-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/30 text-[#4648d4] dark:text-indigo-400">
              <KeyRound className="h-4 w-4" />
            </div>
            <div>
              <h3 className="font-extrabold text-slate-800 dark:text-[#E6EDF3] text-base display-font">
                {language === 'tr' ? 'Şifre Güncelle' : language === 'az' ? 'Şifrəni Yenilə' : 'Update Password'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-[#8B949E]">
                {language === 'tr' ? 'Hesap güvenliğiniz için güçlü bir şifre belirleyin.' : 'Set a strong password for your account security.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowPasswords(!showPasswords)}
            className="p-2 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors cursor-pointer"
            title={showPasswords ? 'Gizle' : 'Göster'}
          >
            {showPasswords ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {hasPassword && (
            <div>
              <label className="block text-xs font-bold text-slate-500 dark:text-[#8B949E] mb-1.5">
                {language === 'tr' ? 'Mevcut Şifre' : 'Current Password'}
              </label>
              <input
                type={showPasswords ? 'text' : 'password'}
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-[#30363D] bg-white dark:bg-[#0D1117] text-slate-800 dark:text-[#E6EDF3] text-sm outline-none focus:border-indigo-500"
              />
            </div>
          )}
          <div>
            <label className="block text-xs font-bold text-slate-500 dark:text-[#8B949E] mb-1.5">
              {language === 'tr' ? 'Yeni Şifre' : 'New Password'}
            </label>
            <input
              type={showPasswords ? 'text' : 'password'}
              required
              minLength={6}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder={language === 'tr' ? 'En az 6 karakter' : 'Min 6 chars'}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-[#30363D] bg-white dark:bg-[#0D1117] text-slate-800 dark:text-[#E6EDF3] text-sm outline-none focus:border-indigo-500"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-500 dark:text-[#8B949E] mb-1.5">
              {language === 'tr' ? 'Yeni Şifre (Tekrar)' : 'Confirm New Password'}
            </label>
            <input
              type={showPasswords ? 'text' : 'password'}
              required
              minLength={6}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder={language === 'tr' ? 'Yeni şifreyi doğrulayın' : 'Confirm password'}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-[#30363D] bg-white dark:bg-[#0D1117] text-slate-800 dark:text-[#E6EDF3] text-sm outline-none focus:border-indigo-500"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <button
            type="button"
            onClick={() => signOut({ callbackUrl: '/' })}
            className="lg:hidden inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-rose-200 dark:border-rose-900/50 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-xs font-bold transition-colors cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
            <span>{language === 'tr' ? 'Hesaptan Çıkış Yap' : 'Log Out'}</span>
          </button>

          <button
            type="submit"
            disabled={isChangingPwd}
            className="ml-auto px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#4648d4] to-[#712ae2] hover:from-[#3b3db8] hover:to-[#5e22be] text-white text-xs font-bold shadow-md disabled:opacity-50 flex items-center gap-2 cursor-pointer transition-all"
          >
            {isChangingPwd && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            <span>{language === 'tr' ? 'Şifreyi Kaydet' : 'Save Password'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
