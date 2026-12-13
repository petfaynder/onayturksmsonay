"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  Bold,
  Italic,
  Underline,
  Heading2,
  Heading3,
  List,
  ListOrdered,
  Quote,
  Link2,
  RemoveFormatting,
  Code2,
  Eye,
  Smartphone,
} from "lucide-react";

interface RichTextEditorProps {
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
  minHeight?: string;
  allowServiceToken?: boolean;
}

export function RichTextEditor({
  value,
  onChange,
  placeholder = "Metninizi buraya yazın...",
  minHeight = "240px",
  allowServiceToken = false,
}: RichTextEditorProps) {
  const editorRef = useRef<HTMLDivElement>(null);
  const [sourceMode, setSourceMode] = useState(false);

  useEffect(() => {
    if (!sourceMode && editorRef.current && editorRef.current.innerHTML !== value) {
      editorRef.current.innerHTML = value || "";
    }
  }, [value, sourceMode]);

  function exec(command: string, commandVal?: string) {
    if (sourceMode) return;
    editorRef.current?.focus();
    document.execCommand(command, false, commandVal);
    if (editorRef.current) {
      onChange(editorRef.current.innerHTML);
    }
  }

  function handleInsertLink() {
    const url = window.prompt("Bağlantı adresini girin (Örn: /whatsapp-numara-alma veya https://...):", "/whatsapp-numara-alma");
    if (url && url.trim()) {
      exec("createLink", url.trim());
    }
  }

  function handleInsertServiceCard() {
    const code = window.prompt(
      "Yazıya gömülecek servis kodunu girin (Örn: whatsapp, telegram, openai, google, instagram, tiktok, discord):",
      "whatsapp"
    );
    if (code && code.trim()) {
      exec("insertText", ` [service:${code.trim().toLowerCase()}] `);
    }
  }

  const btnCls =
    "inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-slate-600 hover:bg-slate-200/80 hover:text-slate-900 transition";

  return (
    <div className="overflow-hidden rounded-xl border border-slate-300 bg-white focus-within:border-indigo-500 focus-within:ring-2 focus-within:ring-indigo-500/15 transition">
      <div className="flex flex-wrap items-center justify-between gap-1 border-b border-slate-200 bg-slate-50 px-2.5 py-2">
        <div className="flex flex-wrap items-center gap-0.5">
          <button type="button" title="Kalın" onClick={() => exec("bold")} className={btnCls}>
            <Bold className="h-4 w-4" />
          </button>
          <button type="button" title="İtalik" onClick={() => exec("italic")} className={btnCls}>
            <Italic className="h-4 w-4" />
          </button>
          <button type="button" title="Altı Çizili" onClick={() => exec("underline")} className={btnCls}>
            <Underline className="h-4 w-4" />
          </button>

          <span className="mx-1 h-5 w-[1px] bg-slate-300" />

          <button type="button" title="Başlık H2" onClick={() => exec("formatBlock", "H2")} className={btnCls}>
            <Heading2 className="h-4 w-4" />
          </button>
          <button type="button" title="Alt Başlık H3" onClick={() => exec("formatBlock", "H3")} className={btnCls}>
            <Heading3 className="h-4 w-4" />
          </button>
          <button
            type="button"
            title="Paragraf"
            onClick={() => exec("formatBlock", "P")}
            className="inline-flex h-8 cursor-pointer items-center justify-center rounded-md px-2 text-xs font-semibold text-slate-600 hover:bg-slate-200/80"
          >
            P
          </button>

          <span className="mx-1 h-5 w-[1px] bg-slate-300" />

          <button type="button" title="Liste" onClick={() => exec("insertUnorderedList")} className={btnCls}>
            <List className="h-4 w-4" />
          </button>
          <button type="button" title="Numaralı Liste" onClick={() => exec("insertOrderedList")} className={btnCls}>
            <ListOrdered className="h-4 w-4" />
          </button>
          <button type="button" title="Alıntı" onClick={() => exec("formatBlock", "BLOCKQUOTE")} className={btnCls}>
            <Quote className="h-4 w-4" />
          </button>
          <button type="button" title="Link Ekle" onClick={handleInsertLink} className={btnCls}>
            <Link2 className="h-4 w-4" />
          </button>
          <button type="button" title="Biçimi Temizle" onClick={() => exec("removeFormat")} className={btnCls}>
            <RemoveFormatting className="h-4 w-4" />
          </button>

          {allowServiceToken && (
            <button
              type="button"
              onClick={handleInsertServiceCard}
              className="ml-1 inline-flex cursor-pointer items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
            >
              <Smartphone className="h-3.5 w-3.5" />
              <span>Servis Kartı Göm ([service:kod])</span>
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={() => setSourceMode((p) => !p)}
          className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100"
        >
          {sourceMode ? <Eye className="h-3.5 w-3.5" /> : <Code2 className="h-3.5 w-3.5" />}
          <span>{sourceMode ? "Görsel Mod" : "HTML Kaynak"}</span>
        </button>
      </div>

      {sourceMode ? (
        <textarea
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          style={{ minHeight }}
          className="w-full p-4 font-mono text-xs text-slate-800 focus:outline-none"
        />
      ) : (
        <div
          ref={editorRef}
          contentEditable
          suppressContentEditableWarning
          onInput={(e) => onChange(e.currentTarget.innerHTML)}
          style={{ minHeight }}
          className="prose prose-sm max-w-none p-4 text-slate-800 focus:outline-none [&_h2]:text-lg [&_h2]:font-bold [&_h2]:mt-4 [&_h2]:mb-2 [&_h3]:text-base [&_h3]:font-bold [&_p]:mb-3 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5"
        />
      )}
    </div>
  );
}
