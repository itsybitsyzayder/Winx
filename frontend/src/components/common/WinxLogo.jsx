export default function WinxLogo({ size = 28, showWordmark = true }) {
  return (
    <span className="d-inline-flex align-items-center gap-2">
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <rect width="64" height="64" rx="16" fill="var(--bg-main)" />
        <rect
          x="2.5"
          y="2.5"
          width="59"
          height="59"
          rx="13.5"
          stroke="var(--accent-primary)"
          strokeOpacity="0.45"
          strokeWidth="2.5"
        />
        <path
          d="M16 20L24.5 44L32 26.5L39.5 44L48 20"
          stroke="var(--accent-primary)"
          strokeWidth="5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      {showWordmark && <span>Winx</span>}
    </span>
  );
}
