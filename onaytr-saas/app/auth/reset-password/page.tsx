"use client";

import { useState, useEffect, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Lock, ArrowRight, Loader2, KeyRound, Eye, EyeOff, AlertCircle } from "lucide-react";
import { useLanguage } from "@/components/LanguageProvider";

function ResetPasswordForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { language, t } = useLanguage();

  const [token, setToken] = useState("");
  const [password, setPassword] = useState("");
  const [passwordConfirm, setPasswordConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const tok = searchParams.get("token") || "";
    setToken(tok);
  }, [searchParams]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    if (!token) {
      setError(
        language === "tr"
          ? "Geçersiz sıfırlama bağlantısı. Lütfen yeni bir bağlantı talep edin."
          : "Invalid password reset link."
      );
      return;
    }

    if (password !== passwordConfirm) {
      setError(t("auth_password_mismatch"));
      return;
    }

    setIsLoading(true);
    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Şifre güncellenemedi.");
        setIsLoading(false);
      } else {
        router.push("/auth/login?reset=true");
      }
    } catch {
      setError(language === "tr" ? "Bağlantı hatası oluştu." : "Connection error.");
      setIsLoading(false);
    }
  };

  return (
    <div className="w-full max-w-md glass-premium p-8 md:p-10 rounded-3xl shadow-xl relative group overflow-hidden">
      <div className="flex flex-col items-center mb-8 relative z-10">
        <div className="h-16 w-16 bg-gradient-to-br from-[#4648d4] to-[#712ae2] rounded-2xl flex items-center justify-center shadow-lg shadow-[#4648d4]/20 mb-4 transform -rotate-3">
          <KeyRound className="h-8 w-8 text-white" />
        </div>
        <h1 className="text-3xl font-black text-slate-800 dark:text-white display-font mb-2">
          {language === "tr" ? "Yeni Şifre Belirle" : "Set New Password"}
        </h1>
        <p className="text-slate-500 dark:text-slate-400 text-sm font-medium text-center">
          {language === "tr"
            ? "Hesabınız için en az 6 karakterli güçlü bir şifre belirleyin."
            : "Choose a strong new password (at least 6 characters)."}
        </p>
      </div>

      {error && (
        <div className="mb-6 p-4 bg-rose-50/80 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-900/50 text-rose-600 dark:text-rose-400 rounded-xl text-sm font-bold flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4 relative z-10">
        <div className="space-y-1.5 text-left">
          <label className="text-[13px] font-bold text-slate-700 dark:text-slate-300 ml-1">
            {language === "tr" ? "Yeni Şifre" : "New Password"}
          </label>
          <div className="relative">
            <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
              <Lock className="h-5 w-5 text-slate-400" />
            </div>
            <input
              type={showPassword ? "text" : "password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={6}
              placeholder="••••••••"
              className="w-full pl-11 pr-12 py-3.5 bg-white/60 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 focus:border-[#4648d4] rounded-xl text-slate-800 dark:text-white outline-none transition-all shadow-sm"
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-400 hover:text-slate-600 cursor-pointer"
            >
              {showPassword ? <EyeOff className="h-4.5 w-4.5" /> : <Eye className="h-4.5 w-4.5" />}
            </button>
          </div>
        </div>

        <div className="space-y-1.5 text-left">
          <label className="text-[13px] font-bold text-slate-700 dark:text-slate-300 ml-1">
            {t("auth_password_confirm")}
          </label>
          <div className="relative">
            <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
              <Lock className="h-5 w-5 text-slate-400" />
            </div>
            <input
              type={showPassword ? "text" : "password"}
              value={passwordConfirm}
              onChange={(e) => setPasswordConfirm(e.target.value)}
              required
              minLength={6}
              placeholder="••••••••"
              className="w-full pl-11 pr-4 py-3.5 bg-white/60 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 focus:border-[#4648d4] rounded-xl text-slate-800 dark:text-white outline-none transition-all shadow-sm"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={isLoading || !token}
          className="w-full mt-4 bg-gradient-to-r from-[#4648d4] to-[#712ae2] hover:from-[#3b3db8] hover:to-[#5e22be] text-white font-bold py-4 rounded-xl shadow-[0_8px_20px_rgba(70,72,212,0.25)] transition-all flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
        >
          {isLoading ? (
            <Loader2 className="h-5 w-5 animate-spin" />
          ) : (
            <>
              {language === "tr" ? "Şifremi Güncelle" : "Update Password"}
              <ArrowRight className="h-5 w-5" />
            </>
          )}
        </button>
      </form>

      <div className="mt-8 text-center relative z-10 border-t border-slate-100 dark:border-slate-800 pt-6">
        <Link
          href="/auth/login"
          className="font-bold text-[#4648d4] hover:text-[#712ae2] hover:underline text-sm flex items-center justify-center gap-1.5"
        >
          <ArrowRight className="h-4 w-4 rotate-180" /> {t("auth_login_link")}
        </Link>
      </div>
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <div className="min-h-[calc(100vh-5rem)] flex items-center justify-center relative overflow-hidden px-4 py-8 bg-[#F8F9FF] dark:bg-[#0D1117]">
      <div className="absolute top-[-10%] left-[-10%] w-[50%] h-[50%] bg-[#4648d4]/10 dark:bg-[#4648d4]/5 rounded-full blur-[120px] -z-10 animate-float"></div>
      <div className="absolute bottom-[-10%] right-[-10%] w-[50%] h-[50%] bg-[#712ae2]/10 dark:bg-[#712ae2]/5 rounded-full blur-[120px] -z-10"></div>
      <div className="absolute inset-0 micro-grid opacity-70 -z-20"></div>
      <Suspense fallback={<Loader2 className="h-8 w-8 animate-spin text-[#4648d4]" />}>
        <ResetPasswordForm />
      </Suspense>
    </div>
  );
}
