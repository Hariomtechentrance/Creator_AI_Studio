/** The app mark: an ink tile with a geometric corner-and-dot glyph. Used by the sidebar, auth and marketing pages. */
export function LogoMark({ size = 28 }: { size?: number }) {
  return (
    <span
      className="relative inline-flex items-center justify-center shrink-0 overflow-hidden"
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.3,
        background: "linear-gradient(160deg, #34343d 0%, #17171c 60%)",
        boxShadow: "inset 0 1px 0 rgba(255,255,255,0.18), 0 1px 2px rgba(23,23,28,0.2), 0 6px 14px -6px rgba(23,23,28,0.45)",
      }}
      aria-hidden
    >
      <svg viewBox="0 0 24 24" width={size * 0.62} height={size * 0.62} fill="none">
        <path d="M6.5 18V12.5a6 6 0 0 1 6-6H18" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" />
        <circle cx="15.8" cy="15.4" r="2.7" fill="#8f86fb" />
      </svg>
    </span>
  );
}
