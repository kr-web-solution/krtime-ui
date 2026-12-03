"use client";

import Image from "next/image";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";

import { formatApiDetail } from "@/lib/api";
import { publicEnv } from "@/lib/env";
import { saveKioskCreds } from "@/lib/kiosk-session";

function ProvisionForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [code, setCode] = useState(params.get("code") ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function provision(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = code.trim();
    if (!trimmed) return;
    if (trimmed.length > 32) {
      setError(
        "That looks like a kiosk secret, not a provisioning code. Use the short one-time code from Create kiosk (or Open display after Rotate).",
      );
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`${publicEnv.apiUrl}/api/v1/kiosks/provision`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: trimmed,
          ble_capable: false,
          app_version: "web-kiosk-1.0",
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(
          formatApiDetail(
            (body as { detail?: unknown }).detail,
            res.statusText || "Provision failed",
          ),
        );
      }
      const data = (await res.json()) as {
        kiosk_id: string;
        kiosk_secret: string;
        name: string;
        office_id: string;
      };
      saveKioskCreds({
        kioskId: data.kiosk_id,
        secret: data.kiosk_secret,
        name: data.name,
        officeId: data.office_id,
      });
      router.replace(`/kiosk/${data.kiosk_id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Provision failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-zinc-950 px-6 text-zinc-50">
      <form
        onSubmit={(e) => void provision(e)}
        className="w-full max-w-md space-y-4 rounded-2xl border border-zinc-700 bg-zinc-900 p-8"
      >
        <div className="flex justify-center">
          <Image
            src="/brand/krws-mark.png"
            alt="KRWS"
            width={72}
            height={72}
            className="object-contain"
          />
        </div>
        <h1 className="text-center font-display text-2xl font-semibold tracking-tight">
          KRTime kiosk
        </h1>
        <p className="text-center text-sm text-zinc-400">
          Enter the one-time provisioning code from Office Manager. Credentials stay in
          this browser profile only.
        </p>
        <label className="block text-sm text-zinc-300">
          Provisioning code
          <input
            className="mt-1 w-full rounded-lg border border-zinc-600 bg-zinc-950 px-3 py-2 text-zinc-50"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            autoFocus
            autoComplete="off"
          />
        </label>
        {error ? <p className="text-sm text-red-400">{error}</p> : null}
        <button
          type="submit"
          disabled={busy}
          className="w-full rounded-lg bg-[#E11D2E] px-4 py-2.5 text-sm font-medium text-white disabled:opacity-50"
        >
          {busy ? "Provisioning…" : "Provision this tablet"}
        </button>
      </form>
    </main>
  );
}

export default function KioskProvisionPage() {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-screen items-center justify-center bg-zinc-950 text-zinc-50">
          Loading…
        </main>
      }
    >
      <ProvisionForm />
    </Suspense>
  );
}
