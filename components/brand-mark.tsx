import Image from "next/image";

import { publicEnv } from "@/lib/env";

export function BrandMark({
  size = 48,
  showWordmark = true,
  className = "",
}: {
  size?: number;
  showWordmark?: boolean;
  className?: string;
}) {
  return (
    <div className={`flex items-center gap-3 ${className}`}>
      <span
        className="inline-flex shrink-0 items-center justify-center"
        style={{ width: size, height: size }}
      >
        <Image
          src="/brand/krws-mark.png"
          alt="KRWS"
          width={size}
          height={size}
          className="h-full w-full object-contain"
          priority
        />
      </span>
      {showWordmark ? (
        <span className="font-display text-xl font-semibold tracking-tight text-ink">
          {publicEnv.appName}
        </span>
      ) : null}
    </div>
  );
}
