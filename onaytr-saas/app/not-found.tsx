import Link from "next/link";
import { headers } from "next/headers";
import { permanentRedirect, redirect } from "next/navigation";
import { ArrowRight, Compass, Home, Smartphone, BookOpen } from "lucide-react";
import prisma from "@/lib/db";

export default async function NotFoundPage() {
  const hdrs = await headers();
  const rawPath = (hdrs.get("x-url") || "").split("?")[0].trim();

  if (rawPath && rawPath.startsWith("/") && rawPath.length <= 240 && !rawPath.startsWith("/_next")) {
    const redir = await prisma.urlRedirect.findUnique({ where: { fromPath: rawPath } }).catch(() => null);
    if (redir && redir.isActive && redir.toPath && redir.toPath !== rawPath) {
      await prisma.urlRedirect
        .update({ where: { id: redir.id }, data: { hitCount: { increment: 1 } } })
        .catch(() => {});
      if (redir.statusCode === 301 || redir.statusCode === 308) {
        permanentRedirect(redir.toPath);
      } else {
        redirect(redir.toPath);
      }
    }

    if (rawPath !== "/proxy-satin-al" && !/\.(ico|png|jpg|svg|map|js|css)$/i.test(rawPath)) {
      const referer = hdrs.get("referer")?.slice(0, 480) || null;
      const safePath = rawPath.slice(0, 190);
      await prisma.notFoundLog
        .upsert({
          where: { path: safePath },
          create: { path: safePath, lastRef: referer, hitCount: 1 },
          update: { hitCount: { increment: 1 }, lastHitAt: new Date(), ...(referer ? { lastRef: referer } : {}) },
        })
        .catch(() => {});
    }
  }

  return (
    <div className="min-h-[80vh] flex items-center justify-center px-4 pt-28 pb-16 relative overflow-hidden">
      <div className="max-w-2xl w-full glass-premium rounded-3xl p-8 md:p-12 text-center space-y-6 shadow-xl border border-slate-200/60 dark:border-slate-800">
        <div className="w-16 h-16 rounded-2xl bg-[#4648d4]/10 text-[#4648d4] flex items-center justify-center mx-auto">
          <Compass className="w-8 h-8" />
        </div>
        <div className="space-y-2">
          <span className="text-xs font-black uppercase tracking-widest text-[#4648d4]">404 • Sayfa Bulunamadı</span>
          <h1 className="text-3xl md:text-4xl font-black text-slate-900 dark:text-white display-font">
            Aradığınız Bağlantı Mevcut Değil
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 font-medium max-w-md mx-auto leading-relaxed">
            Sayfa taşınmış veya kaldırılmış olabilir. Aktif sanal numara servislerimize ve rehberlerimize aşağıdaki bağlantılardan ulaşabilirsiniz.
          </p>
        </div>

        <div className="grid sm:grid-cols-3 gap-3 pt-2 text-left">
          <Link
            href="/services"
            className="p-4 rounded-2xl bg-white dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 hover:border-[#4648d4] transition-all group"
          >
            <Smartphone className="w-5 h-5 text-[#4648d4] mb-2" />
            <div className="text-xs font-black text-slate-800 dark:text-white group-hover:text-[#4648d4]">Tüm Servisler</div>
            <div className="text-[11px] text-slate-500">150+ ülke ve fiyatlar</div>
          </Link>
          <Link
            href="/whatsapp-numara-alma"
            className="p-4 rounded-2xl bg-white dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 hover:border-[#4648d4] transition-all group"
          >
            <ArrowRight className="w-5 h-5 text-emerald-500 mb-2" />
            <div className="text-xs font-black text-slate-800 dark:text-white group-hover:text-[#4648d4]">WhatsApp Onay</div>
            <div className="text-[11px] text-slate-500">Anlık fiziksel SIM</div>
          </Link>
          <Link
            href="/blog"
            className="p-4 rounded-2xl bg-white dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 hover:border-[#4648d4] transition-all group"
          >
            <BookOpen className="w-5 h-5 text-indigo-500 mb-2" />
            <div className="text-xs font-black text-slate-800 dark:text-white group-hover:text-[#4648d4]">Rehberler</div>
            <div className="text-[11px] text-slate-500">Dijital gizlilik & ipuçları</div>
          </Link>
        </div>

        <div className="pt-2">
          <Link
            href="/"
            className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-gradient-to-r from-[#4648d4] to-[#712ae2] text-white text-xs font-bold shadow-lg shadow-[#4648d4]/20 hover:opacity-95 transition-all"
          >
            <Home className="w-4 h-4" />
            <span>Ana Sayfaya Dön</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
