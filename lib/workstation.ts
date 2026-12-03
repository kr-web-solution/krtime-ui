/** Browser workstation secret for Office Manager one-device trust. */

const KEY = "krtime_workstation_secret";

export function getWorkstationSecret(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(KEY);
}

export function setWorkstationSecret(secret: string): void {
  localStorage.setItem(KEY, secret);
}

export function clearWorkstationSecret(): void {
  localStorage.removeItem(KEY);
}

export function workstationLabel(): string {
  if (typeof navigator === "undefined") return "Browser workstation";
  const ua = navigator.userAgent;
  if (/Edg\//.test(ua)) return "Edge workstation";
  if (/Chrome\//.test(ua)) return "Chrome workstation";
  if (/Firefox\//.test(ua)) return "Firefox workstation";
  if (/Safari\//.test(ua)) return "Safari workstation";
  return "Browser workstation";
}
