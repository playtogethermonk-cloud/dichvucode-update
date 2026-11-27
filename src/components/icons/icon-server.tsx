import type { IconProps } from "./types"

export function IconServer({ size = 18, className }: IconProps) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 18 18" fill="none" className={className}>
      {/* Top Server Chassis */}
      <rect x="2.25" y="2.75" width="13.5" height="4.75" rx="1" fill="currentColor" fillOpacity="0.3" />
      <rect x="2.25" y="2.75" width="13.5" height="4.75" rx="1" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="4.75" cy="5.125" r="0.75" fill="currentColor" />
      <line x1="8" y1="5.125" x2="13.25" y2="5.125" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />

      {/* Bottom Server Chassis */}
      <rect x="2.25" y="10.5" width="13.5" height="4.75" rx="1" fill="currentColor" fillOpacity="0.3" />
      <rect x="2.25" y="10.5" width="13.5" height="4.75" rx="1" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="4.75" cy="12.875" r="0.75" fill="currentColor" />
      <line x1="8" y1="12.875" x2="13.25" y2="12.875" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  )
}
