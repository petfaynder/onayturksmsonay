"use client";

import React from "react";
import { Printer } from "lucide-react";

export function PrintReportButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 print:hidden"
    >
      <Printer className="h-4 w-4" />
      <span>PDF Olarak Yazdır / Kaydet</span>
    </button>
  );
}
