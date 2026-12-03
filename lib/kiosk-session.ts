const PREFIX = "krtime_kiosk_";

export type KioskCreds = {
  kioskId: string;
  secret: string;
  name: string;
  officeId: string;
};

export function saveKioskCreds(creds: KioskCreds): void {
  sessionStorage.setItem(`${PREFIX}${creds.kioskId}`, JSON.stringify(creds));
}

export function loadKioskCreds(kioskId: string): KioskCreds | null {
  const raw = sessionStorage.getItem(`${PREFIX}${kioskId}`);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as KioskCreds;
  } catch {
    return null;
  }
}

export function clearKioskCreds(kioskId: string): void {
  sessionStorage.removeItem(`${PREFIX}${kioskId}`);
}
