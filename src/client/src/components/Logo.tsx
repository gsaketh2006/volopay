interface LogoProps {
  compact?: boolean;
}

export function Logo({ compact = false }: LogoProps) {
  return (
    <div className="flex items-center gap-2.5">
      <svg
        width="28"
        height="28"
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect
          x="4"
          y="3"
          width="19"
          height="25"
          rx="3"
          fill="#FFFFFF"
          stroke="#0F766E"
          strokeWidth="2"
        />
        <path
          d="M9 10H18M9 15H15M9 20H12.5"
          stroke="#667085"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
        <circle cx="22.5" cy="22.5" r="7" fill="#0F766E" />
        <path
          d="M19.5 22.5L21.5 24.5L25.5 20.5"
          stroke="#FFFFFF"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      {!compact && (
        <div className="leading-tight">
          <div className="text-sm font-semibold tracking-tight text-ink">ScopeDesk</div>
          <div className="text-[11px] text-muted">Client approval</div>
        </div>
      )}
    </div>
  );
}
