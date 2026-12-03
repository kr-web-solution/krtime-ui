"use client";

import QRCode from "qrcode";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";

import { Spinner } from "@/components/busy";
import { PageSkeleton } from "@/components/skeleton";
import { api } from "@/lib/api";

type Office = { id: string; name: string; code: string };

type OfficeQr = {
  office_id: string;
  office_name: string | null;
  kiosk_id: string;
  qr_payload: string;
  window_seconds: number;
  seconds_remaining: number;
  serial: number;
};

export default function KiosksPage() {
  const [offices, setOffices] = useState<Office[]>([]);
  const [officeId, setOfficeId] = useState("");
  const [qr, setQr] = useState<OfficeQr | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(10);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [flash, setFlash] = useState(false);
  const lastPayload = useRef("");

  useEffect(() => {
    void (async () => {
      try {
        const o = await api<Office[]>("/api/v1/offices");
        setOffices(o);
        if (o[0]) setOfficeId((prev) => prev || o[0].id);
        setError(null);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Failed to load offices");
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const refreshQr = useCallback(async (oid: string) => {
    if (!oid) return;
    try {
      const data = await api<OfficeQr>(`/api/v1/kiosks/office/${oid}/qr`);
      setQr(data);
      setSecondsLeft(data.seconds_remaining);
      setError(null);
      if (data.qr_payload !== lastPayload.current) {
        lastPayload.current = data.qr_payload;
        setFlash(true);
        window.setTimeout(() => setFlash(false), 400);
        const url = await QRCode.toDataURL(data.qr_payload, {
          width: 440,
          margin: 2,
          color: { dark: "#0a0a0a", light: "#ffffff" },
        });
        setQrDataUrl(url);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load QR");
    }
  }, []);

  useEffect(() => {
    if (!officeId) return;
    lastPayload.current = "";
    void refreshQr(officeId);
    const poll = window.setInterval(() => void refreshQr(officeId), 1500);
    const tick = window.setInterval(() => {
      setSecondsLeft((s) => (s > 1 ? s - 1 : 1));
    }, 1000);
    return () => {
      window.clearInterval(poll);
      window.clearInterval(tick);
    };
  }, [officeId, refreshQr]);

  if (loading) {
    return <PageSkeleton variant="split" />;
  }

  const selected = offices.find((o) => o.id === officeId);

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <div>
        <h1 className="font-display text-2xl font-semibold text-ink">KRTime Kiosk</h1>
        <p className="mt-1 max-w-2xl text-sm text-muted">
          Show this QR at the office. It refreshes every 10 seconds and changes again
          right after someone scans. A display kiosk is created automatically for the
          selected office — no tablet provisioning required for this screen.
        </p>
        <p className="mt-2 text-xs text-muted">
          Optional dedicated tablet: open{" "}
          <Link className="text-primary underline" href="/kiosk">
            /kiosk
          </Link>{" "}
          on the device after creating a kiosk via API if you need a separate hardware
          display.
        </p>
      </div>

      <label className="block max-w-sm text-sm text-muted">
        Office
        <select
          className="mt-1 block w-full rounded-control border border-border bg-surface px-3 py-2 text-ink"
          value={officeId}
          onChange={(e) => setOfficeId(e.target.value)}
        >
          {offices.length === 0 ? <option value="">No offices</option> : null}
          {offices.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name} ({o.code})
            </option>
          ))}
        </select>
      </label>

      {error ? <p className="text-sm text-danger">{error}</p> : null}

      {officeId ? (
        <section className="rounded-card border border-border bg-surface p-6 sm:p-10">
          <div className="flex flex-col items-center gap-4 text-center">
            <div>
              <p className="font-display text-xl font-semibold text-ink">
                {qr?.office_name ?? selected?.name ?? "Office"}
              </p>
              <p className="mt-1 text-sm text-muted">
                Scan to check in · refreshes in{" "}
                <span className="font-semibold text-ink">{secondsLeft}s</span>
              </p>
            </div>

            <div
              className={`rounded-2xl bg-white p-4 shadow-sm transition ${
                flash ? "ring-4 ring-primary/40 scale-[1.01]" : "ring-1 ring-border"
              }`}
            >
              {qrDataUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={qrDataUrl}
                  alt="Office check-in QR"
                  className="h-[280px] w-[280px] sm:h-[360px] sm:w-[360px]"
                />
              ) : (
                <div className="flex h-[280px] w-[280px] flex-col items-center justify-center gap-3 text-sm text-muted sm:h-[360px] sm:w-[360px]">
                  <Spinner className="h-7 w-7" tone="primary" />
                  <span>Loading QR…</span>
                </div>
              )}
            </div>

            <div className="h-2 w-full max-w-xs overflow-hidden rounded-full bg-surface-2">
              <div
                className="h-full rounded-full bg-primary transition-[width] duration-1000 ease-linear"
                style={{
                  width: `${Math.max(
                    4,
                    ((secondsLeft || 1) / (qr?.window_seconds || 10)) * 100,
                  )}%`,
                }}
              />
            </div>
          </div>
        </section>
      ) : (
        <p className="text-sm text-muted">Create an office first, then open this page.</p>
      )}
    </div>
  );
}
