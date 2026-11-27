import type { IconProps } from "./types"

export function IconCloud({ size = 18, className }: IconProps) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 18 18" fill="none" className={className}>
      <path
        d="M4.5 14.25H13.125C14.7819 14.25 16.125 12.9069 16.125 11.25C16.125 9.71802 14.9796 8.45391 13.4947 8.27402C13.2023 5.76616 11.0811 3.75 8.625 3.75C6.4522 3.75 4.60072 5.33596 4.15926 7.42385C2.85453 7.84883 1.875 9.07223 1.875 10.5C1.875 12.5711 3.55393 14.25 4.5 14.25Z"
        fill="currentColor"
        fillOpacity="0.3"
      />
      <path
        d="M4.5 14.25H13.125C14.7819 14.25 16.125 12.9069 16.125 11.25C16.125 9.71802 14.9796 8.45391 13.4947 8.27402C13.2023 5.76616 11.0811 3.75 8.625 3.75C6.4522 3.75 4.60072 5.33596 4.15926 7.42385C2.85453 7.84883 1.875 9.07223 1.875 10.5C1.875 12.5711 3.55393 14.25 4.5 14.25Z"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M6.5 11H11.5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
