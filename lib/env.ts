/** Public runtime config — values come from .env / .env.production only. */

function required(name: string, value: string | undefined): string {
  if (!value) {
    throw new Error(`Missing required env: ${name}`);
  }
  return value;
}

// Next.js only inlines NEXT_PUBLIC_* when accessed as static property paths
// (process.env.NEXT_PUBLIC_APP_NAME). Dynamic process.env[name] is undefined in the browser.
export const publicEnv = {
  appName: required("NEXT_PUBLIC_APP_NAME", process.env.NEXT_PUBLIC_APP_NAME),
  apiUrl: required("NEXT_PUBLIC_API_URL", process.env.NEXT_PUBLIC_API_URL),
};
