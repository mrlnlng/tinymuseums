/** The same mark the game draws beside a verified member's name (assets/toolbar/verified.png). */
export default function VerifiedBadge() {
  return (
    <svg className="st-verified" viewBox="0 0 24 24" role="img" aria-label="Verified">
      <path fill="#2f8fe0" d="M12 1.2l2.7 2 3.3-.3 1.3 3.1 3 1.5-.4 3.3 1.5 3-2.3 2.4-.2 3.4-3.2.9-1.9 2.8L12 22.4l-3.8.9-1.9-2.8-3.2-.9-.2-3.4L.6 13.8l1.5-3-.4-3.3 3-1.5L6 2.9l3.3.3z" />
      <path fill="none" stroke="#fff" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" d="M7.4 12.4l3.1 3.1 6-6.4" />
    </svg>
  )
}
