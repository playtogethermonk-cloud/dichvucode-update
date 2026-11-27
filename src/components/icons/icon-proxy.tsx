import type { IconProps } from "./types"

/** Network-route glyph for Proxy services (visually distinct from the VPS cloud icon). */
export function IconProxy({ size = 18, className }: IconProps) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 18 18" fill="none" className={className}>
      <path d="M5.1 5.1 7.4 7.4M12.9 5.1 10.6 7.4M5.1 12.9 7.4 10.6M12.9 12.9 10.6 10.6" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" />
      <circle cx="9" cy="9" r="2.55" fill="currentColor" fillOpacity=".22" stroke="currentColor" strokeWidth="1.2" />
      <circle cx="3.7" cy="3.7" r="1.65" fill="currentColor" fillOpacity=".28" stroke="currentColor" strokeWidth="1.1" />
      <circle cx="14.3" cy="3.7" r="1.65" fill="currentColor" fillOpacity=".28" stroke="currentColor" strokeWidth="1.1" />
      <circle cx="3.7" cy="14.3" r="1.65" fill="currentColor" fillOpacity=".28" stroke="currentColor" strokeWidth="1.1" />
      <circle cx="14.3" cy="14.3" r="1.65" fill="currentColor" fillOpacity=".28" stroke="currentColor" strokeWidth="1.1" />
    </svg>
  )
}
