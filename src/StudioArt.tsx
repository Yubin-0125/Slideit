// Decorative slide covers for the creation screen. These never enter a project.
export function StudioArt() {
  return (
    <svg
      className="studio-art"
      viewBox="0 0 365 152"
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="lav" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop stopColor="#a79aff" />
          <stop offset="1" stopColor="#6955f4" />
        </linearGradient>
        <linearGradient id="mint" x1="0%" y1="30%" x2="100%" y2="80%">
          <stop stopColor="#bdffe4" />
          <stop offset="1" stopColor="#61deb8" />
        </linearGradient>
        <filter id="paper" x="-30%" y="-40%" width="168%" height="200%">
          <feDropShadow
            dx="0"
            dy="6"
            stdDeviation="5"
            floodColor="#322964"
            floodOpacity=".14"
          />
        </filter>
        <clipPath id="cover">
          <rect width="160" height="94" rx="9" />
        </clipPath>
      </defs>
      <g filter="url(#paper)">
        <g transform="translate(208 13) rotate(14)">
          <rect width="145" height="87" rx="8" fill="#24213e" />
          <path d="M104 15h25M115 20h14" stroke="#bab0e9" strokeWidth="2" />
          {[16, 27, 46, 35, 53].map((h, i) => (
            <rect
              key={h}
              x={51 + i * 16}
              y={75 - h}
              rx="2"
              width={11}
              height={h}
              fill={i % 2 ? "#8980fa" : "url(#mint)"}
            />
          ))}
        </g>
        <g transform="translate(108 19) rotate(-2)">
          <rect width="149" height="91" rx="8" fill="#fff" />
          <path d="M14 15h50" stroke="#24213e" strokeWidth="5" />
          <path d="M14 26h37m-37 5h24" stroke="#bab7c9" strokeWidth="2" />
          <circle cx="107" cy="46" r="29" fill="#eceafb" />
          <path d="M107 46V17A29 29 0 1 1 78 46Z" fill="#afa2ff" />
          <path d="M107 15a31 31 0 0 1 31 31h-31Z" fill="#202035" />
          <path d="M109 48h29a29 29 0 0 1-29 29Z" fill="#b5fa80" />
        </g>
        <g transform="translate(17 53) rotate(-10)">
          <g clipPath="url(#cover)">
            <rect width="160" height="94" fill="url(#lav)" />
            <text
              x="14"
              y="49"
              fontFamily="Arial, sans-serif"
              fontSize="36"
              fontWeight="bold"
              letterSpacing="-2.5"
              fill="white"
            >
              Aa
            </text>
            <path
              d="M16 62h42m-42 6h29"
              stroke="#f5f3ff"
              strokeWidth="2.7"
              strokeLinecap="round"
            />
            <g transform="translate(126 51) rotate(-27)">
              {Array.from({ length: 31 }, (_, i) => (
                <ellipse
                  key={i}
                  rx={40}
                  ry={15}
                  transform={`rotate(${i * 5.8}) translate(9 0)`}
                  stroke="#302586"
                  strokeWidth="1.15"
                />
              ))}
            </g>
          </g>
        </g>
      </g>
      <path
        fill="#7463f5"
        d="M66 4q.9 13 14 14-13 1-14 14-1-13-14-14Q65 17 66 4Z"
      />
      <path fill="#b1a6ff" d="M38 25q.5 7 8 8-7.5 1-8 8-1-7-8-8 7-1 8-8Z" />
    </svg>
  );
}
