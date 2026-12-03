"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { BusyLabel } from "@/components/busy";
import { PasswordInput } from "@/components/password-input";
import { api, ApiError } from "@/lib/api";
import {
  type Me,
  type Portal,
  canAccessOfficePortal,
  canAccessSuperPortal,
  detectPortal,
  hasRolePayload,
  normalizeMe,
} from "@/lib/auth";
import { PASSWORD_HINT, validatePasswordStrength } from "@/lib/password";
import {
  getWorkstationSecret,
  setWorkstationSecret,
  workstationLabel,
} from "@/lib/workstation";

type TokenOut = {
  access_token: string;
  expires_in: number;
  must_change_password: boolean;
};

type TrustCheck = {
  status: string;
  channel?: string;
  device_secret?: string;
  trusted_label?: string;
  pending_request_id?: string | null;
  message?: string;
};

/** Unified login — portal is auto-detected from the account after sign-in. */
export function LoginForm({ portal = "auto" }: { portal?: Portal | "auto" }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [wrongDevice, setWrongDevice] = useState<{
    trustedLabel?: string;
    pendingId?: string | null;
  } | null>(null);
  const [pending, startTransition] = useTransition();
  const [requesting, setRequesting] = useState(false);
  const [mustChange, setMustChange] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  function resolvePortal(me: Me): Portal | null {
    if (portal === "super") {
      return canAccessSuperPortal(me) ? "super" : null;
    }
    if (portal === "office") {
      return canAccessOfficePortal(me) ? "office" : null;
    }
    // auto: prefer Super Admin / org-wide, else Office Manager
    if (canAccessSuperPortal(me)) return "super";
    if (canAccessOfficePortal(me)) return "office";
    return null;
  }

  async function enterOfficePortal(resolved: Portal) {
    const secret = getWorkstationSecret();
    const check = await api<TrustCheck>("/api/v1/trusted-devices/check", {
      method: "POST",
      body: JSON.stringify({
        channel: "WEB",
        device_secret: secret,
        label: workstationLabel(),
      }),
    });
    if (check.status === "TRUSTED") {
      if (check.device_secret) setWorkstationSecret(check.device_secret);
      localStorage.setItem("krtime_portal", resolved);
      router.push(`/dashboard`);
      return;
    }
    if (check.status === "WRONG_DEVICE") {
      setWrongDevice({
        trustedLabel: check.trusted_label,
        pendingId: check.pending_request_id,
      });
      return;
    }
    setError(check.message ?? "Device check failed");
  }

  async function finishLogin(me: Me) {
    const resolved = resolvePortal(me) ?? detectPortal(me);
    if (portal === "super" && !canAccessSuperPortal(me)) {
      localStorage.removeItem("krtime_access");
      setError("This account cannot use the organization console.");
      return;
    }
    if (portal === "office" && !canAccessOfficePortal(me)) {
      localStorage.removeItem("krtime_access");
      setError("This account is not an Office Manager.");
      return;
    }
    if (!canAccessSuperPortal(me) && !canAccessOfficePortal(me)) {
      localStorage.removeItem("krtime_access");
      setError("This account has no admin portal access.");
      return;
    }

    if (resolved === "super") {
      localStorage.setItem("krtime_portal", "super");
      router.push(`/dashboard`);
      return;
    }

    await enterOfficePortal("office");
  }

  const bypassEnabled =
    process.env.NEXT_PUBLIC_ENABLE_LOGIN_BYPASS === "true";
  const bypassEmail =
    process.env.NEXT_PUBLIC_DEV_BYPASS_EMAIL?.trim() || "admin@example.com";
  const bypassPassword =
    process.env.NEXT_PUBLIC_DEV_BYPASS_PASSWORD?.trim() || "";

  async function loginWithCredentials(loginEmail: string, loginPassword: string) {
    const data = await api<TokenOut>("/api/v1/auth/login", {
      method: "POST",
      body: JSON.stringify({ email: loginEmail, password: loginPassword }),
    });
    localStorage.setItem("krtime_access", data.access_token);

    const me = normalizeMe(await api<Me>("/api/v1/auth/me"));
    if (!hasRolePayload(me)) {
      localStorage.removeItem("krtime_access");
      setError(
        "Account roles missing from API. Restart krtime-api (uvicorn) and try again.",
      );
      return;
    }
    if (data.must_change_password || me.must_change_password) {
      setEmail(loginEmail);
      setPassword(loginPassword);
      setCurrentPassword(loginPassword);
      setMustChange(true);
      return;
    }
    await finishLogin(me);
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setWrongDevice(null);
    startTransition(async () => {
      try {
        await loginWithCredentials(email, password);
      } catch (err) {
        setError(err instanceof ApiError ? err.message : "Login failed");
      }
    });
  }

  function onBypassLogin() {
    if (!bypassEnabled || !bypassPassword) {
      setError("Login bypass is not configured.");
      return;
    }
    setError(null);
    setWrongDevice(null);
    setEmail(bypassEmail);
    setPassword(bypassPassword);
    startTransition(async () => {
      try {
        await loginWithCredentials(bypassEmail, bypassPassword);
      } catch (err) {
        setError(err instanceof ApiError ? err.message : "Bypass login failed");
      }
    });
  }

  function onChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const pwdErr = validatePasswordStrength(newPassword);
    if (pwdErr) {
      setError(pwdErr);
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("New passwords do not match");
      return;
    }
    startTransition(async () => {
      try {
        const data = await api<TokenOut>("/api/v1/auth/change-password", {
          method: "POST",
          body: JSON.stringify({
            current_password: currentPassword,
            new_password: newPassword,
          }),
        });
        localStorage.setItem("krtime_access", data.access_token);
        setMustChange(false);
        setPassword(newPassword);
        setCurrentPassword("");
        setNewPassword("");
        setConfirmPassword("");
        setError(null);
        const me = normalizeMe(await api<Me>("/api/v1/auth/me"));
        await finishLogin(me);
      } catch (err) {
        setError(err instanceof ApiError ? err.message : "Password update failed");
      }
    });
  }

  async function requestDeviceChange() {
    setRequesting(true);
    setError(null);
    try {
      const res = await api<{ id: string; device_secret?: string | null }>(
        "/api/v1/trusted-devices/request-change",
        {
          method: "POST",
          body: JSON.stringify({
            channel: "WEB",
            label: workstationLabel(),
          }),
        },
      );
      if (res.device_secret) setWorkstationSecret(res.device_secret);
      setWrongDevice({
        trustedLabel: wrongDevice?.trustedLabel,
        pendingId: res.id,
      });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Request failed");
    } finally {
      setRequesting(false);
    }
  }

  if (mustChange) {
    return (
      <form className="mt-8 space-y-4" onSubmit={onChangePassword}>
        <p className="text-sm font-medium text-ink">Set a new password to continue</p>
        <p className="text-xs text-muted">{PASSWORD_HINT}</p>
        <PasswordInput
          label="Current password"
          required
          value={currentPassword}
          onChange={setCurrentPassword}
          autoComplete="current-password"
        />
        <PasswordInput
          label="New password"
          required
          value={newPassword}
          onChange={setNewPassword}
          autoComplete="new-password"
        />
        <PasswordInput
          label="Confirm new password"
          required
          value={confirmPassword}
          onChange={setConfirmPassword}
          autoComplete="new-password"
        />
        {error ? <p className="text-sm text-danger">{error}</p> : null}
        <button
          type="submit"
          disabled={pending}
          className="mt-2 w-full rounded-control bg-primary px-4 py-3 font-medium text-primary-contrast transition hover:brightness-95 disabled:opacity-70"
        >
          <BusyLabel busy={pending} idle="Update password" busyText="Updating…" />
        </button>
      </form>
    );
  }

  if (wrongDevice) {
    return (
      <div className="mt-8 space-y-4">
        <p className="text-sm font-medium text-ink">This is not your trusted device.</p>
        {wrongDevice.trustedLabel ? (
          <p className="text-sm text-muted">
            Trusted workstation: {wrongDevice.trustedLabel}
          </p>
        ) : null}
        {wrongDevice.pendingId ? (
          <p className="text-sm text-muted">Waiting for approval.</p>
        ) : (
          <button
            type="button"
            disabled={requesting}
            onClick={() => void requestDeviceChange()}
            className="w-full rounded-control bg-primary px-4 py-3 font-medium text-primary-contrast transition hover:brightness-95 disabled:opacity-70"
          >
            <BusyLabel
              busy={requesting}
              idle="Request to change trusted device to this device"
              busyText="Requesting…"
            />
          </button>
        )}
        {error ? <p className="text-sm text-danger">{error}</p> : null}
        <button
          type="button"
          className="w-full text-sm text-muted underline"
          onClick={() => {
            localStorage.removeItem("krtime_access");
            setWrongDevice(null);
          }}
        >
          Back to login
        </button>
      </div>
    );
  }

  return (
    <form className="mt-2 space-y-4" onSubmit={onSubmit}>
      <label className="block space-y-1.5 text-sm">
        <span className="text-muted">Email</span>
        <input
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="w-full rounded-control border border-border bg-surface-2 px-3 py-2.5 text-ink outline-none ring-primary focus:ring-2"
          autoComplete="username"
        />
      </label>
      <PasswordInput
        label="Password"
        required
        value={password}
        onChange={setPassword}
        autoComplete="current-password"
      />
      {error ? <p className="text-sm text-danger">{error}</p> : null}
      <button
        type="submit"
        disabled={pending}
        className="mt-2 w-full rounded-control bg-primary px-4 py-3 font-medium text-primary-contrast transition hover:brightness-95 disabled:opacity-70"
      >
        <BusyLabel busy={pending} idle="Continue" busyText="Signing in…" />
      </button>
      {bypassEnabled && bypassPassword ? (
        <button
          type="button"
          disabled={pending}
          onClick={onBypassLogin}
          className="w-full rounded-control border border-dashed border-border bg-surface-2 px-4 py-3 text-sm font-medium text-ink transition hover:bg-surface disabled:opacity-70"
        >
          <BusyLabel
            busy={pending}
            idle="Dev bypass — Super Admin"
            busyText="Signing in…"
          />
        </button>
      ) : null}
    </form>
  );
}
