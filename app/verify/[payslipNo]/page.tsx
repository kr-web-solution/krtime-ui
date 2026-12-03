"use client";

import { useParams } from "next/navigation";
import { useState } from "react";

import { BrandMark } from "@/components/brand-mark";
import { api } from "@/lib/api";

type VerifyResult = {
  status: string;
  payslip_no?: string;
  month?: string;
  employer_name?: string;
  employee_name_masked?: string;
  version?: number;
};

export default function VerifyPayslipPage() {
  const params = useParams<{ payslipNo: string }>();
  const payslipNo = decodeURIComponent(params.payslipNo ?? "");
  const [code, setCode] = useState("");
  const [result, setResult] = useState<VerifyResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    try {
      const r = await api<VerifyResult>(
        `/api/v1/payslips/verify/${encodeURIComponent(payslipNo)}?code=${encodeURIComponent(code)}`,
      );
      setResult(r);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Verify failed");
      setResult(null);
    }
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center bg-bg px-6 py-16">
      <BrandMark size={56} />
      <p className="mt-6 mb-8 text-muted">
        Payslip verification — amounts are never shown
      </p>
      <p className="mb-2 text-sm text-ink">Payslip no.</p>
      <p className="mb-4 font-mono text-sm text-ink">{payslipNo || "—"}</p>
      <label className="mb-4 block text-sm text-muted">
        Verification code
        <input
          className="mt-1 w-full rounded-control border border-border bg-surface px-3 py-2 text-ink outline-none ring-primary focus:ring-2"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          autoComplete="off"
        />
      </label>
      <button
        type="button"
        className="rounded-control bg-primary px-4 py-2 text-primary-contrast"
        onClick={() => void submit()}
      >
        Verify
      </button>
      {error ? <p className="mt-4 text-danger">{error}</p> : null}
      {result ? (
        <div className="mt-6 rounded-card border border-border bg-surface p-4 text-sm">
          <p className="font-display text-lg font-medium capitalize text-ink">
            {result.status}
          </p>
          {result.status !== "invalid" ? (
            <>
              <p className="mt-2 text-muted">Month: {result.month}</p>
              <p className="text-muted">Employer: {result.employer_name}</p>
              <p className="text-muted">Employee: {result.employee_name_masked}</p>
              <p className="text-muted">Version: {result.version}</p>
            </>
          ) : null}
        </div>
      ) : null}
    </main>
  );
}
