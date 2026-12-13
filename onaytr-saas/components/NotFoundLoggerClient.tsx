"use client";

import { useEffect } from "react";

export default function NotFoundLoggerClient() {
  useEffect(() => {
    const path = window.location.pathname;
    if (!path || path === "/proxy-satin-al") return;
    fetch("/api/seo/log-404", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path, referrer: document.referrer || "" }),
    })
      .then((r) => r.json())
      .then((d) => {
        if (d?.redirectTo && typeof d.redirectTo === "string" && d.redirectTo !== path) {
          window.location.replace(d.redirectTo);
        }
      })
      .catch(() => {});
  }, []);

  return null;
}
