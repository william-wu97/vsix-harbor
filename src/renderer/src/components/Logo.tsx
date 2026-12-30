import { useId } from 'react'

export function Logo({ size = 28, className }: { size?: number; className?: string }) {
  const rawId = useId()
  const uid = rawId.replace(/[^a-zA-Z0-9]/g, '')
  const gradientId = `vh-logo-grad-${uid}`
  const sheenId = `vh-logo-sheen-${uid}`

  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 1024 1024"
      role="img"
      aria-label="VSIX Harbor"
    >
      <defs>
        <linearGradient id={gradientId} x1="80" y1="40" x2="940" y2="980" gradientUnits="userSpaceOnUse">
          <stop stopColor="#4F8DFF" />
          <stop offset="0.55" stopColor="#2F7BF3" />
          <stop offset="1" stopColor="#0EA5E9" />
        </linearGradient>
        <linearGradient id={sheenId} x1="512" y1="32" x2="512" y2="620" gradientUnits="userSpaceOnUse">
          <stop stopColor="#FFFFFF" stopOpacity="0.28" />
          <stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
        </linearGradient>
      </defs>
      <rect x="32" y="32" width="960" height="960" rx="232" fill={`url(#${gradientId})`} />
      <rect x="32" y="32" width="960" height="960" rx="232" fill={`url(#${sheenId})`} />
      <rect
        x="462"
        y="188"
        width="100"
        height="330"
        rx="50"
        fill="#FFFFFF"
      />
      <path
        d="M356 418 L512 574 L668 418"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth="96"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M250 610 V690 C250 751 299 800 360 800 H664 C725 800 774 751 774 690 V610"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth="90"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}
