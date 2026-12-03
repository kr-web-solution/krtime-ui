"use client";

import { useState } from "react";
import { HiEye, HiEyeSlash } from "react-icons/hi2";

type Props = {
  value: string;
  onChange: (value: string) => void;
  label?: string;
  required?: boolean;
  disabled?: boolean;
  autoComplete?: string;
  placeholder?: string;
  hint?: string;
  id?: string;
  className?: string;
  inputClassName?: string;
};

export function PasswordInput({
  value,
  onChange,
  label,
  required,
  disabled,
  autoComplete = "current-password",
  placeholder,
  hint,
  id,
  className,
  inputClassName,
}: Props) {
  const [show, setShow] = useState(false);

  const field = (
    <div className="relative mt-1">
      <input
        id={id}
        type={show ? "text" : "password"}
        required={required}
        disabled={disabled}
        value={value}
        placeholder={placeholder}
        autoComplete={autoComplete}
        onChange={(e) => onChange(e.target.value)}
        className={
          inputClassName ??
          "w-full rounded-control border border-border bg-surface-2 px-3 py-2.5 pr-10 text-ink outline-none ring-primary focus:ring-2 disabled:opacity-70"
        }
      />
      <button
        type="button"
        tabIndex={-1}
        aria-label={show ? "Hide password" : "Show password"}
        onClick={() => setShow((v) => !v)}
        className="absolute inset-y-0 right-0 flex items-center px-3 text-muted hover:text-ink"
      >
        {show ? <HiEyeSlash className="h-5 w-5" /> : <HiEye className="h-5 w-5" />}
      </button>
    </div>
  );

  if (!label && !hint) {
    return <div className={className}>{field}</div>;
  }

  return (
    <label className={`block space-y-1.5 text-sm ${className ?? ""}`}>
      {label ? <span className="text-muted">{label}</span> : null}
      {field}
      {hint ? <span className="block text-xs text-muted">{hint}</span> : null}
    </label>
  );
}
