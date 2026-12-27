import { cn } from "@/lib/utils";

export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={cn("shrink-0", className)} aria-hidden>
      <defs>
        <radialGradient id="ballGrad" cx="35%" cy="30%" r="80%">
          <stop offset="0%" stopColor="#ff7ab8" />
          <stop offset="55%" stopColor="#ff2e93" />
          <stop offset="100%" stopColor="#c2005f" />
        </radialGradient>
      </defs>
      <circle cx="32" cy="32" r="29" fill="url(#ballGrad)" />
      <circle cx="32" cy="32" r="21" fill="#fff" />
      <text
        x="32"
        y="41"
        textAnchor="middle"
        fontFamily="Archivo Black, sans-serif"
        fontSize="30"
        fill="#0b1020"
      >
        B
      </text>
      <circle cx="15" cy="17" r="4.2" fill="#fff" />
      <circle cx="49" cy="17" r="4.2" fill="#fff" />
      <circle cx="12" cy="45" r="3.2" fill="#ffd166" />
      <circle cx="52" cy="47" r="3.2" fill="#4fa3ff" />
    </svg>
  );
}

export function Brand({ className, size = "md" }: { className?: string; size?: "sm" | "md" | "lg" }) {
  const markSize = size === "lg" ? "h-16 w-16" : size === "sm" ? "h-7 w-7" : "h-10 w-10";
  const textSize = size === "lg" ? "text-4xl" : size === "sm" ? "text-sm" : "text-xl";
  return (
    <div className={cn("flex items-center gap-3", className)}>
      <BrandMark className={markSize} />
      <div className="leading-none">
        <div className={cn("font-display tracking-tight text-white", textSize)}>
          BINGO<span className="text-magenta">LIVE</span>
          <span className="ml-2 align-middle font-round text-[10px] font-bold tracking-normal text-white/45">v1.0.5</span>
        </div>
        {size === "lg" && <div className="mt-2 text-sm text-white/60">みんなで回す、リアルタイムビンゴ</div>}
      </div>
    </div>
  );
}
