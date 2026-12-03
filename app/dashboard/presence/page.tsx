"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Presence merged into Live attendance — keep old URL working. */
export default function PresenceRedirectPage() {
  const router = useRouter();

  useEffect(() => {
    router.replace("/dashboard/attendance");
  }, [router]);

  return (
    <p className="text-sm text-muted">Redirecting to Live attendance & presence…</p>
  );
}
