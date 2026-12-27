"use client";

import React, { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { PlusCircle, Sparkles, Wand2, ArrowRightLeft, Trash2, Power, Edit3, X } from "lucide-react";
import { RichTextEditor } from "./RichTextEditor";
import { useToast } from "@/components/ToastProvider";

const inputCls =
  "w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100";
const labelCls = "mb-1.5 block text-xs font-semibold text-slate-700";

const DEFAULT_HTML =
  "<p><strong>Kısa Uzman Yanıtı:</strong> Rehber yazınızı buraya yazın veya sağ üstteki AI butonuyla tam otonom taslak üretin. Araç çubuğundaki <strong>Servis Kartı Göm</strong> butonuyla metin içine canlı [service:whatsapp] dönüşüm kartı ekleyebilirsiniz.</p><h2>Adım Adım Doğrulama Rehberi</h2><p>...</p>";

export function BlogStudioClient({
  categories,
}: {
  categories: Array<{ id: string; name: string }>;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const editIdParam = searchParams.get("edit");

  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [metaTitle, setMetaTitle] = useState("");
  const [metaDescription, setMetaDescription] = useState("");
  const [blogCategoryId, setBlogCategoryId] = useState(categories[0]?.id || "");
  const [focusKeyword, setFocusKeyword] = useState("");
  const [excerpt, setExcerpt] = useState("");
  const [coverImageUrl, setCoverImageUrl] = useState("");
  const [contentHtml, setContentHtml] = useState(DEFAULT_HTML);
  const [embeddedServices, setEmbeddedServices] = useState("whatsapp");
  const [isPillarPage, setIsPillarPage] = useState(false);
  const [saving, setSaving] = useState(false);
  const [drafting, setDrafting] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (!editIdParam) return;
    let active = true;
    (async () => {
      try {
        const res = await fetch(`/api/admin/blog/${editIdParam}`, { cache: "no-store" });
        const json = await res.json();
        if (!res.ok || !json.post || !active) return;
        const p = json.post;
        setEditingId(p.id);
        setTitle(p.title || "");
        setSlug(p.slug || "");
        setMetaTitle(p.metaTitle || "");
        setMetaDescription(p.metaDescription || "");
        setBlogCategoryId(p.blogCategoryId || categories[0]?.id || "");
        setFocusKeyword(p.focusKeyword || "");
        setExcerpt(p.excerpt || "");
        setCoverImageUrl(p.coverImageUrl || "");
        setContentHtml(p.contentHtml || DEFAULT_HTML);
        const emb = Array.isArray(p.embeddedServicesJson) ? p.embeddedServicesJson.join(", ") : p.relatedServiceCode || "whatsapp";
        setEmbeddedServices(emb);
        setIsPillarPage(Boolean(p.isPillarPage));
        setMsg({ ok: true, text: `"${p.title}" düzenleme modunda yüklendi.` });
        window.scrollTo({ top: 0, behavior: "smooth" });
      } catch {
        // ignore
      }
    })();
    return () => {
      active = false;
    };
  }, [editIdParam, categories]);

  function resetForm() {
    setEditingId(null);
    setTitle("");
    setSlug("");
    setMetaTitle("");
    setMetaDescription("");
    setFocusKeyword("");
    setExcerpt("");
    setCoverImageUrl("");
    setContentHtml(DEFAULT_HTML);
    setEmbeddedServices("whatsapp");
    setIsPillarPage(false);
    router.replace("/admin/seo-blog");
  }

  async function handleAiDraft() {
    if (!focusKeyword.trim()) {
      setMsg({ ok: false, text: "AI taslak için önce Odak Anahtar Kelime alanını doldurun (Örn: whatsapp sanal numara alma)." });
      return;
    }
    setDrafting(true);
    setMsg(null);
    try {
      const catName = categories.find((c) => c.id === blogCategoryId)?.name || "SMS Onay Rehberleri";
      const res = await fetch("/api/admin/blog/ai-draft", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ focusKeyword, categoryName: catName }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Taslak üretilemedi.");
      setTitle(data.draft.title || "");
      setMetaTitle(data.draft.metaTitle || "");
      setMetaDescription(data.draft.metaDescription || "");
      setExcerpt(data.draft.excerpt || "");
      setContentHtml(data.draft.contentHtml || "");
      setMsg({
        ok: true,
        text: `SEO taslağı oluşturuldu (${data.modelUsed})! Görsel editörde inceleyip kaydedebilirsiniz.`,
      });
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : "AI taslak hatası." });
    } finally {
      setDrafting(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    try {
      if (editingId) {
        const res = await fetch(`/api/admin/blog/${editingId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title,
            slug: slug.trim() || undefined,
            metaTitle: metaTitle.trim(),
            metaDescription: metaDescription.trim(),
            blogCategoryId,
            coverImageUrl: coverImageUrl.trim(),
            focusKeyword,
            excerpt,
            contentHtml,
            embeddedServices,
            isPillarPage,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Güncelleme hatası");
        setMsg({
          ok: true,
          text: `Değişiklikler kaydedildi: /blog/${data.post.slug}`,
        });
        router.refresh();
      } else {
        const res = await fetch("/api/admin/blog", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title,
            metaTitle: metaTitle.trim() || undefined,
            metaDescription: metaDescription.trim() || undefined,
            blogCategoryId,
            coverImageUrl: coverImageUrl.trim() || undefined,
            focusKeyword,
            excerpt,
            contentHtml,
            embeddedServices,
            isPillarPage,
            publishNow: true,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Hata");
        setMsg({
          ok: true,
          text: `Yazı yayınlandı ve IndexNow + Sitemap'e bildirildi: /blog/${data.post.slug} (SEO Skoru: ${data.post.seoScore}/100)`,
        });
        setTitle("");
        setMetaTitle("");
        setMetaDescription("");
        setExcerpt("");
        setCoverImageUrl("");
        router.refresh();
      }
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : "Kayıt hatası." });
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
          {editingId ? <Edit3 className="h-4 w-4 text-amber-600" /> : <PlusCircle className="h-4 w-4 text-indigo-600" />}
          <span>{editingId ? "Mevcut SEO Rehber Yazısını Düzenle" : "Yeni Servis Entegreli SEO Blog Yazısı Yayınla"}</span>
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <X className="h-3.5 w-3.5" />
              <span>Yeni Yazı Moduna Dön</span>
            </button>
          )}
          <button
            type="button"
            disabled={drafting}
            onClick={handleAiDraft}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-50"
          >
            <Wand2 className="h-3.5 w-3.5" />
            <span>{drafting ? "LiteLLM AI Taslak Üretiyor..." : "AI ile 900+ Kelime SEO Taslak Üret"}</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label className={labelCls}>Odak Anahtar Kelime</label>
          <input
            value={focusKeyword}
            onChange={(e) => setFocusKeyword(e.target.value)}
            placeholder="Örn: whatsapp business sanal numara alma"
            className={inputCls}
          />
        </div>
        <div>
          <label className={labelCls}>Blog Kategorisi</label>
          <select
            value={blogCategoryId}
            onChange={(e) => setBlogCategoryId(e.target.value)}
            className={inputCls}
          >
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <div className={editingId ? "sm:col-span-1" : "sm:col-span-2"}>
          <label className={labelCls}>Yazı Başlığı (H1)</label>
          <input
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Örn: WhatsApp Business Yabancı Sanal Numara ile Nasıl Kurulur?"
            className={inputCls}
          />
        </div>

        {editingId && (
          <div>
            <label className={labelCls}>URL Slug (/blog/...)</label>
            <input
              value={slug}
              onChange={(e) => setSlug(e.target.value)}
              placeholder="whatsapp-business-sanal-numara"
              className={`${inputCls} font-mono text-xs`}
            />
          </div>
        )}

        <div>
          <label className={labelCls}>Google Meta Title (Opsiyonel — 48-60 kr)</label>
          <input
            value={metaTitle}
            onChange={(e) => setMetaTitle(e.target.value)}
            placeholder="Boş bırakılırsa H1 başlığı kullanılır"
            className={inputCls}
          />
        </div>

        <div>
          <label className={labelCls}>Google Meta Description (Opsiyonel — 130-156 kr)</label>
          <input
            value={metaDescription}
            onChange={(e) => setMetaDescription(e.target.value)}
            placeholder="Boş bırakılırsa özet metin kullanılır"
            className={inputCls}
          />
        </div>

        <div className="sm:col-span-2">
          <label className={labelCls}>Kısa Özet (Kart &amp; Giriş Özeti)</label>
          <input
            required
            value={excerpt}
            onChange={(e) => setExcerpt(e.target.value)}
            placeholder="135-155 karakterlik tıklama odaklı özet metin..."
            className={inputCls}
          />
        </div>

        <div>
          <label className={labelCls}>Kapak Görseli URL (Opsiyonel)</label>
          <input
            value={coverImageUrl}
            onChange={(e) => setCoverImageUrl(e.target.value)}
            placeholder="https://images.unsplash.com/..."
            className={inputCls}
          />
        </div>

        <div>
          <label className={labelCls}>İlişkili Servis Kodları (Virgülle Ayırın)</label>
          <input
            value={embeddedServices}
            onChange={(e) => setEmbeddedServices(e.target.value)}
            placeholder="whatsapp, telegram, openai"
            className={inputCls}
          />
        </div>

        <div className="sm:col-span-2">
          <label className={labelCls}>
            Yazı İçeriği (Görsel Editör — Tek Tıkla [service:kod] Servis Kartı Gömebilirsiniz)
          </label>
          <RichTextEditor
            value={contentHtml}
            onChange={setContentHtml}
            minHeight="280px"
            allowServiceToken
          />
        </div>
      </div>

      <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
        <input
          type="checkbox"
          checked={isPillarPage}
          onChange={(e) => setIsPillarPage(e.target.checked)}
          className="h-4 w-4 accent-indigo-600"
        />
        <span>Ana Rehber (Pillar Page) olarak işaretle</span>
      </label>

      {msg && (
        <p className={`text-xs font-semibold ${msg.ok ? "text-emerald-700" : "text-rose-600"}`}>
          {msg.text}
        </p>
      )}

      <div>
        <button
          type="submit"
          disabled={saving}
          className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50"
        >
          <Sparkles className="h-4 w-4" />
          <span>
            {saving
              ? "Kaydediliyor..."
              : editingId
                ? "Değişiklikleri Kaydet & Güncelle"
                : "Yazıyı Yayınla & Sitemap'e Ekle"}
          </span>
        </button>
      </div>
    </form>
  );
}

export function BlogRowActions({ id, status }: { id: string; status: string }) {
  const router = useRouter();
  const { showToast, showConfirm } = useToast();
  const [busy, setBusy] = useState(false);

  async function toggleStatus() {
    setBusy(true);
    await fetch(`/api/admin/blog/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: status === "PUBLISHED" ? "DRAFT" : "PUBLISHED" }),
    });
    setBusy(false);
    showToast(status === "PUBLISHED" ? "Yazı taslağa alındı." : "Yazı yayınlandı.", "success");
    router.refresh();
  }

  function remove() {
    showConfirm("Blog Yazısını Sil", "Bu blog yazısını kalıcı olarak silmek istiyor musunuz?", async () => {
      setBusy(true);
      await fetch(`/api/admin/blog/${id}`, { method: "DELETE" });
      setBusy(false);
      showToast("Blog yazısı silindi.", "success");
      router.refresh();
    });
  }

  return (
    <div className="flex items-center gap-1.5">
      <button
        type="button"
        disabled={busy}
        onClick={() => router.push(`/admin/seo-blog?edit=${id}`)}
        className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800 hover:bg-amber-100"
      >
        <Edit3 className="h-3.5 w-3.5" />
        <span>Düzenle</span>
      </button>
      <button
        type="button"
        disabled={busy}
        onClick={toggleStatus}
        className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
      >
        <Power className="h-3.5 w-3.5" />
        <span>{status === "PUBLISHED" ? "Taslağa Al" : "Yayınla"}</span>
      </button>
      <button
        type="button"
        disabled={busy}
        onClick={remove}
        title="Sil"
        className="inline-flex cursor-pointer items-center rounded-lg border border-rose-200 bg-rose-50 p-1.5 text-rose-600 hover:bg-rose-100"
      >
        <Trash2 className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

export function RedirectCreatorForm() {
  const router = useRouter();
  const [fromPath, setFromPath] = useState("");
  const [toPath, setToPath] = useState("");
  const [msg, setMsg] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    const res = await fetch("/api/admin/redirects", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fromPath, toPath, statusCode: 301 }),
    });
    const data = await res.json();
    if (!res.ok) {
      setMsg(data.error || "Hata");
    } else {
      setMsg(`301 Yönlendirme eklendi: ${fromPath} → ${toPath}`);
      setFromPath("");
      setToPath("");
      router.refresh();
    }
  }

  return (
    <form onSubmit={submit} className="mt-3 space-y-2.5 border-t border-slate-200 pt-3">
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <input
          required
          value={fromPath}
          onChange={(e) => setFromPath(e.target.value)}
          placeholder="Eski URL (/eski-sayfa)"
          className={`${inputCls} font-mono text-xs`}
        />
        <input
          required
          value={toPath}
          onChange={(e) => setToPath(e.target.value)}
          placeholder="Yeni URL (/whatsapp-numara-alma)"
          className={`${inputCls} font-mono text-xs`}
        />
      </div>
      {msg && <p className="text-xs font-medium text-emerald-700">{msg}</p>}
      <button
        type="submit"
        className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
      >
        <ArrowRightLeft className="h-3.5 w-3.5" />
        <span>301 Yönlendirme Ekle</span>
      </button>
    </form>
  );
}
