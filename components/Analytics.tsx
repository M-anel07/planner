"use client";

import Script from "next/script";
import { useEffect, useState } from "react";

const GA_ID = process.env.NEXT_PUBLIC_GA_ID;
const KEY = "agenda:analytics-consent";

/** Google Analytics, chargé seulement après accord explicite (bandeau de consentement). */
export default function Analytics() {
  const [consent, setConsent] = useState<"yes" | "no" | "unset" | null>(null);

  useEffect(() => {
    const v = localStorage.getItem(KEY);
    setConsent(v === "yes" || v === "no" ? v : "unset");
  }, []);

  if (!GA_ID || consent === null) return null;

  const choose = (v: "yes" | "no") => {
    localStorage.setItem(KEY, v);
    setConsent(v);
  };

  return (
    <>
      {consent === "yes" && (
        <>
          <Script src={`https://www.googletagmanager.com/gtag/js?id=${GA_ID}`} strategy="afterInteractive" />
          <Script id="ga-init" strategy="afterInteractive">
            {`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${GA_ID}');`}
          </Script>
        </>
      )}
      {consent === "unset" && (
        <div
          role="dialog"
          aria-label="Mesure d'audience"
          className="fixed inset-x-3 bottom-20 z-50 mx-auto max-w-md rounded-xl border border-ligne bg-white p-4 shadow-lg md:bottom-4 md:left-auto md:right-4 md:mx-0"
        >
          <p className="text-sm text-marine">
            J’utilise Google Analytics pour mesurer l’audience de l’app. Cela dépose des cookies. Tu peux refuser,
            l’app fonctionne pareil.
          </p>
          <div className="mt-3 flex gap-2">
            <button
              onClick={() => choose("yes")}
              className="rounded-lg bg-marine px-3 py-1.5 text-sm font-semibold text-white"
            >
              Accepter
            </button>
            <button
              onClick={() => choose("no")}
              className="rounded-lg border border-ligne px-3 py-1.5 text-sm font-semibold text-marine"
            >
              Refuser
            </button>
          </div>
        </div>
      )}
    </>
  );
}
