"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import QRCode from "qrcode";
import { useCallback, useEffect, useRef, useState } from "react";

import { formatApiDetail } from "@/lib/api";
import { publicEnv } from "@/lib/env";
import { loadKioskCreds, type KioskCreds } from "@/lib/kiosk-session";

type QrPayload = {
  qr_payload: string;
  seconds_remaining?: number;
  window_seconds?: number;
  serial?: number;
  office_name?: string;
};

export default function KioskDisplayPage() {
  const params = useParams<{ kioskId: string }>();
  const kioskId = params.kioskId;

  const [creds, setCreds] = useState<KioskCreds | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [expiresIn, setExpiresIn] = useState(15);
  const [secondsLeft, setSecondsLeft] = useState(15);
  const [officeName, setOfficeName] = useState<string | null>(null);
  const [online, setOnline] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [flash, setFlash] = useState(false);
  const lastPayload = useRef<string>("");

  useEffect(() => {
    setCreds(loadKioskCreds(kioskId));
  }, [kioskId]);

  const headers = useCallback((c: KioskCreds) => {
    return {
      "Content-Type": "application/json",
      "X-Kiosk-Id": c.kioskId,
      "X-Kiosk-Secret": c.secret,
    };
  }, []);

  const heartbeat = useCallback(
    async (c: KioskCreds) => {
      const res = await fetch(`${publicEnv.apiUrl}/api/v1/kiosks/heartbeat`, {
        method: "POST",
        headers: headers(c),
        body: JSON.stringify({
          battery_pct: null,
          charging: true,
          ble_state: false,
          app_version: "web-kiosk-1.0",
          local_time_ms: Date.now(),
        }),
      });
      setOnline(res.ok);
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(
          formatApiDetail(
            (body as { detail?: unknown }).detail,
            "Heartbeat failed",
          ),
        );
      }
    },
    [headers],
  );

  const refreshQr = useCallback(
    async (c: KioskCreds) => {
      const res = await fetch(`${publicEnv.apiUrl}/api/v1/kiosks/qr`, {
        headers: headers(c),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(
          formatApiDetail(
            (body as { detail?: unknown }).detail,
            "QR fetch failed",
          ),
        );
      }
      const data = (await res.json()) as QrPayload;
      const text = data.qr_payload;
      const remaining = data.seconds_remaining ?? data.window_seconds ?? 15;
      setExpiresIn(data.window_seconds ?? 15);
      setSecondsLeft(remaining);
      if (data.office_name) setOfficeName(data.office_name);
      if (text !== lastPayload.current) {
        lastPayload.current = text;
        setFlash(true);
        window.setTimeout(() => setFlash(false), 450);
        const url = await QRCode.toDataURL(text, {
          width: 560,
          margin: 2,
          color: { dark: "#0a0a0a", light: "#ffffff" },
        });
        setQrDataUrl(url);
      }
    },
    [headers],
  );

  useEffect(() => {
    if (!creds) return;
    let cancelled = false;

    async function cycle() {
      try {
        await refreshQr(creds!);
        if (!cancelled) setError(null);
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : "Kiosk error");
          setOnline(false);
        }
      }
    }

    void heartbeat(creds).then(() => cycle()).catch(() => setOnline(false));
    // Poll often so a scan bumps the QR within ~1–2s
    const qrTimer = setInterval(() => void cycle(), 1500);
    const hbTimer = setInterval(() => {
      void heartbeat(creds!).catch(() => setOnline(false));
    }, 30000);
    const countdown = setInterval(() => {
      setSecondsLeft((s) => Math.max(0, s - 1));
    }, 1000);

    return () => {
      cancelled = true;
      clearInterval(qrTimer);
      clearInterval(hbTimer);
      clearInterval(countdown);
    };
  }, [creds, heartbeat, refreshQr]);

  // When countdown hits 0, force a refresh for the next time window
  useEffect(() => {
    if (!creds || secondsLeft > 0) return;
    void refreshQr(creds).catch(() => undefined);
  }, [secondsLeft, creds, refreshQr]);

  if (!creds) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center gap-4 bg-zinc-950 px-6 text-zinc-50">
        <p className="text-lg">This browser is not set up for this kiosk yet.</p>
        <p className="max-w-md text-center text-sm text-zinc-400">
          Create a kiosk in Admin → KRTime Kiosk, then open the provisioning link once
          on this tablet.
        </p>
        <Link
          className="rounded-lg bg-[#E11D2E] px-4 py-2 text-sm"
          href={`/kiosk`}
        >
          Enter provisioning code
        </Link>
      </main>
    );
  }

  return (
    <main className="flex min-h-screen flex-col items-center justify-between bg-zinc-950 px-6 py-8 text-zinc-50">
      <header className="flex w-full max-w-3xl items-center justify-between">
        <div>
          <p className="text-xs uppercase tracking-[0.25em] text-zinc-500">KRTime check-in</p>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            {officeName ?? creds.name}
          </h1>
        </div>
        <div className="flex items-center gap-2 rounded-full border border-zinc-700 px-3 py-1.5 text-sm">
          <span
            className={`inline-block h-2.5 w-2.5 rounded-full ${
              online ? "bg-emerald-400" : "bg-[#E11D2E]"
            }`}
          />
          {online ? "Live" : "Offline"}
        </div>
      </header>

      <section className="flex flex-1 flex-col items-center justify-center gap-5">
        <div
          className={`rounded-3xl bg-white p-5 shadow-2xl transition ${
            flash ? "scale-[1.03] ring-4 ring-[#E11D2E]/40" : "scale-100"
          }`}
        >
          {qrDataUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={qrDataUrl}
              alt="Attendance QR"
              className="h-[min(72vw,520px)] w-[min(72vw,520px)]"
            />
          ) : (
            <div className="flex h-64 w-64 items-center justify-center text-zinc-400">
              Loading QR…
            </div>
          )}
        </div>
        <p className="text-5xl font-medium tabular-nums text-zinc-100">
          {secondsLeft}
          <span className="ml-1 text-2xl text-zinc-500">s</span>
        </p>
        <p className="max-w-md text-center text-sm text-zinc-400">
          Scan with the KRTime employee app. Code refreshes every {expiresIn}s, and
          instantly after each successful scan.
        </p>
        {error ? <p className="text-sm text-red-400">{error}</p> : null}
      </section>

      <footer className="text-xs text-zinc-600">{creds.name}</footer>
    </main>
  );
}
