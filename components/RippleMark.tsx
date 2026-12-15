/** Small GhostDrop mark: a teal dot inside two thin rings, with a coral speck. Decorative. */
export function RippleMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden="true" focusable="false">
      <circle cx="24" cy="24" r="22" fill="none" stroke="var(--color-ripple-teal)" strokeWidth="1" opacity="0.35" />
      <circle cx="24" cy="24" r="16.5" fill="none" stroke="var(--color-ripple-teal)" strokeWidth="1.2" strokeDasharray="2.5 3.5" strokeLinecap="round" opacity="0.7" />
      <circle cx="24" cy="24" r="9" fill="var(--color-ripple-teal)" />
      <circle cx="39" cy="10" r="2.4" fill="var(--color-ripple-coral)" />
    </svg>
  )
}
