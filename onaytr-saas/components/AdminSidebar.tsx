"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Users,
  ShoppingCart,
  Settings,
  LogOut,
  ArrowLeft,
  ListOrdered,
  Globe,
  LifeBuoy,
  Tag,
  ClipboardList,
  Megaphone,
  Sparkles,
  BookOpen,
  Menu,
  X,
  Smartphone,
  Sun,
  Moon,
} from "lucide-react";
import { signOut } from "next-auth/react";
import { useTheme } from "@/components/ThemeProvider";

export default function AdminSidebar() {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const { isDark, toggleDark } = useTheme();

  const menuItems = [
    { name: "Dashboard", icon: LayoutDashboard, href: "/admin" },
    { name: "Otonom SEO & AI", icon: Sparkles, href: "/admin/seo-kontrol" },
    { name: "Blog & 301 Stüdyosu", icon: BookOpen, href: "/admin/seo-blog" },
    { name: "Kullanıcılar", icon: Users, href: "/admin/users" },
    { name: "Servisler", icon: ListOrdered, href: "/admin/services" },
    { name: "Ülkeler", icon: Globe, href: "/admin/countries" },
    { name: "Siparişler", icon: ShoppingCart, href: "/admin/orders" },
    { name: "Kuponlar", icon: Tag, href: "/admin/coupons" },
    { name: "Destek & İletişim", icon: LifeBuoy, href: "/admin/tickets" },
    { name: "Duyurular", icon: Megaphone, href: "/admin/announcements" },
    { name: "Audit Log", icon: ClipboardList, href: "/admin/audit" },
    { name: "Ayarlar", icon: Settings, href: "/admin/settings" },
  ];

  const renderLinks = (onNavigate?: () => void) => (
    <>
      <nav className="flex-1 p-4 space-y-1.5 overflow-y-auto">
        {menuItems.map((item) => {
          const isActive =
            item.href === "/admin"
              ? pathname === "/admin"
              : pathname === item.href || pathname?.startsWith(`${item.href}/`);
          return (
            <Link
              key={item.name}
              href={item.href}
              onClick={onNavigate}
              className={`flex items-center gap-3 px-4 py-2.5 rounded-xl transition-all font-bold text-[13.5px] ${
                isActive
                  ? "bg-gradient-to-r from-teal-500 to-emerald-500 text-white shadow-md"
                  : "text-slate-600 dark:text-[#8B949E] hover:bg-white/60 dark:hover:bg-[#21262D] hover:text-teal-600 dark:hover:text-teal-400"
              }`}
            >
              <item.icon className="h-4.5 w-4.5 shrink-0" />
              <span>{item.name}</span>
            </Link>
          );
        })}
      </nav>

      <div className="p-4 border-t border-slate-200/60 dark:border-[#30363D] space-y-1.5">
        <Link
          href="/dashboard"
          onClick={onNavigate}
          className="flex items-center gap-3 px-4 py-2.5 rounded-xl transition-all font-bold text-[13.5px] text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50/70 dark:hover:bg-indigo-950/30"
        >
          <Smartphone className="h-4.5 w-4.5" />
          Kullanıcı Paneli
        </Link>
        <Link
          href="/"
          onClick={onNavigate}
          className="flex items-center gap-3 px-4 py-2.5 rounded-xl transition-all font-bold text-[13.5px] text-slate-600 dark:text-[#8B949E] hover:bg-white/60 dark:hover:bg-[#21262D] hover:text-slate-800 dark:hover:text-white"
        >
          <ArrowLeft className="h-4.5 w-4.5" />
          Siteye Dön
        </Link>
        <button
          onClick={() => signOut({ callbackUrl: "/" })}
          className="w-full flex items-center gap-3 px-4 py-2.5 rounded-xl transition-all font-bold text-[13.5px] text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30 hover:text-rose-600 cursor-pointer"
        >
          <LogOut className="h-4.5 w-4.5" />
          Çıkış Yap
        </button>
      </div>
    </>
  );

  return (
    <>
      {/* Mobile Sticky Top Header */}
      <div className="md:hidden fixed top-0 left-0 right-0 h-16 px-4 bg-white/95 dark:bg-[#161B22]/95 backdrop-blur-lg border-b border-slate-200 dark:border-[#30363D] z-50 flex items-center justify-between shadow-xs">
        <Link href="/admin" className="text-xl font-black text-slate-800 dark:text-white tracking-tight flex items-center display-font">
          Onay<span className="text-teal-600">TR</span>
          <span className="ml-2 text-[10px] font-bold bg-rose-100 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 px-2 py-0.5 rounded-md">
            ADMIN
          </span>
        </Link>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleDark}
            aria-label="Tema Değiştir"
            className="p-2 rounded-xl border border-slate-200 dark:border-[#30363D] text-slate-600 dark:text-yellow-400 cursor-pointer"
          >
            {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={() => setMobileOpen(!mobileOpen)}
            aria-label={mobileOpen ? "Menüyü Kapat" : "Menüyü Aç"}
            className="p-2 rounded-xl border border-slate-200 dark:border-[#30363D] text-slate-700 dark:text-[#E6EDF3] cursor-pointer"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="md:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative w-72 max-w-[82vw] h-full bg-white dark:bg-[#161B22] border-r border-slate-200 dark:border-[#30363D] shadow-2xl flex flex-col z-10">
            <div className="p-5 border-b border-slate-200/70 dark:border-[#30363D] flex items-center justify-between">
              <div className="text-xl font-black text-slate-800 dark:text-white tracking-tight flex items-center display-font">
                Onay<span className="text-teal-600">TR</span>
                <span className="ml-2 text-[10px] font-bold bg-rose-100 text-rose-600 px-2 py-0.5 rounded-md">
                  ADMIN
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {renderLinks(() => setMobileOpen(false))}
          </aside>
        </div>
      )}

      {/* Desktop Sidebar */}
      <aside className="fixed left-0 top-0 h-screen w-64 bg-white/85 dark:bg-[#161B22] backdrop-blur-xl border-r border-slate-200/80 dark:border-[#30363D] shadow-xl z-50 hidden md:flex flex-col">
        <div className="p-6 border-b border-slate-200/60 dark:border-[#30363D] flex items-center justify-between">
          <div className="text-2xl font-black text-slate-800 dark:text-white tracking-tight flex items-center display-font">
            Onay<span className="text-teal-600">TR</span>
            <span className="ml-2 text-xs font-bold bg-rose-100 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 px-2 py-0.5 rounded-md">
              ADMIN
            </span>
          </div>
          <button
            type="button"
            onClick={toggleDark}
            title="Tema Değiştir"
            className="p-2 rounded-xl border border-slate-200/80 dark:border-[#30363D] text-slate-500 dark:text-yellow-400 hover:bg-slate-100 dark:hover:bg-[#21262D] transition-colors cursor-pointer"
          >
            {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>

        {renderLinks()}
      </aside>
    </>
  );
}
