"use client";

import { useEffect } from "react";
import Link from "next/link";
import { AlertTriangle, Home, RefreshCw } from "lucide-react";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[OnayTR GlobalError]", error);
  }, [error]);

  return (
    <div className="min-h-[80vh] flex items-center justify-center px-4 py-24 relative overflow-hidden">
      <div className="max-w-lg w-full glass-premium rounded-3xl p-8 md:p-10 text-center space-y-6 shadow-xl border border-slate-200/70 dark:border-slate-800">
        <div className="w-16 h-16 rounded-2xl bg-rose-500/10 text-rose-500 flex items-center justify-center mx-auto">
          <AlertTriangle className="w-8 h-8" />
        </div>
        <div className="space-y-2">
          <span className="text-xs font-black uppercase tracking-widest text-rose-500">
            Geçici Bir Sorun Oluştu
          </span>
          <h1 className="text-2xl md:text-3xl font-black text-slate-900 dark:text-white display-font">
            Sayfa Yüklenirken Hata Alındı
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 font-medium leading-relaxed">
            Beklenmeyen bir teknik aksaklık oluştu. Aşağıdaki butondan sayfayı yeniden deneyebilir veya ana sayfaya dönebilirsiniz.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
          <button
            onClick={reset}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-gradient-to-r from-[#4648d4] to-[#712ae2] text-white text-xs font-bold shadow-lg shadow-[#4648d4]/20 hover:opacity-95 transition-all cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
            <span>Tekrar Dene</span>
          </button>
          <Link
            href="/"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold hover:border-[#4648d4] transition-all"
          >
            <Home className="w-4 h-4" />
            <span>Ana Sayfaya Dön</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
