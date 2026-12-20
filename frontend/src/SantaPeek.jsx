// A small Santa that sits on top of the sidebar account card.
// Pure SVG, no dependencies. Sizing and position come from sidebar-theme.css (.santa-peek).

export default function SantaPeek() {
  return (
    <svg className="santa-peek" viewBox="0 0 40 44" aria-hidden="true">
      {/* Face */}
      <ellipse cx="20" cy="29" rx="11" ry="8" fill="#f6c7a1" />

      {/* Beard and moustache */}
      <path
        d="M9 29 C9 38 14 42.5 20 42.5 C26 42.5 31 38 31 29 C28 32.5 24 33 20 33 C16 33 12 32.5 9 29Z"
        fill="#ffffff"
      />
      <ellipse cx="16.2" cy="31.2" rx="4.6" ry="2.6" fill="#ffffff" />
      <ellipse cx="23.8" cy="31.2" rx="4.6" ry="2.6" fill="#ffffff" />

      {/* Nose and eyes */}
      <circle cx="20" cy="28.6" r="2.3" fill="#e8907a" />
      <circle cx="15.4" cy="26.6" r="1.15" fill="#1b2b3d" />
      <circle cx="24.6" cy="26.6" r="1.15" fill="#1b2b3d" />

      {/* Red hat, flopping to the right */}
      <path
        d="M6 21 C6 9 14 4 22 4 C29 4 34 9 36 16 L34 21Z"
        fill="#d7263d"
      />
      <path d="M6 21 C6 14 9 9 14 6.5 C11 10 10.5 15 11 21Z" fill="#b81c30" opacity=".55" />

      {/* Fur brim and pom-pom */}
      <rect x="3" y="18" width="34" height="7" rx="3.5" fill="#ffffff" />
      <circle cx="36" cy="17" r="4" fill="#ffffff" />
    </svg>
  );
}