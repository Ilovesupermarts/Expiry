/**
 * Hand-sketched mini kitchen-journal SVG doodles for the 6 expiry sections
 * plus an organic felt-tip underline for urgent horizons.
 */
export function SectionDoodle({ sectionId }) {
  const common = {
    className: 'expiry-section-doodle',
    width: 21,
    height: 21,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 2,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': true,
  }

  switch (sectionId) {
    case 'tomorrow':
      // Hand-drawn alarm clock ringing
      return (
        <svg {...common}>
          <circle cx="12" cy="13" r="7.2" />
          <path d="M12 9.4v3.8l2.5 1.5" />
          <path d="M5.2 4.6c1.1-1 2.4-1.4 3.5-1" />
          <path d="M18.8 4.6c-1.1-1-2.4-1.4-3.5-1" />
          <path d="M7.2 19.2l-1.4 1.6" />
          <path d="M16.8 19.2l1.4 1.6" />
          <path d="M3 7.8l-1-1.3" />
          <path d="M21 7.8l1-1.3" />
        </svg>
      )
    case 'week1':
      // Hand-drawn mini tear-off calendar
      return (
        <svg {...common}>
          <path d="M4.5 7.2c0-1.1.8-1.9 2-1.9h11c1.2 0 2 .8 2 1.9v11.4c0 1.2-.8 2-2 2h-11c-1.2 0-2-.8-2-2V7.2z" />
          <path d="M8.5 3.4v3.4" />
          <path d="M15.5 3.4v3.4" />
          <path d="M4.8 10.4h14.4" />
          <path d="M9.5 14.5l1.6 1.6 3.5-3.4" />
        </svg>
      )
    case 'week2':
      // Hand-drawn hourglass
      return (
        <svg {...common}>
          <path d="M6.5 3.8h11" />
          <path d="M6.5 20.2h11" />
          <path d="M7.8 4c0 4.2 4.2 5.7 4.2 8s-4.2 3.8-4.2 8" />
          <path d="M16.2 4c0 4.2-4.2 5.7-4.2 8s4.2 3.8 4.2 8" />
          <path d="M10.2 17.6h3.6" />
        </svg>
      )
    case 'month1':
      // Hand-drawn botanical herb sprig
      return (
        <svg {...common}>
          <path d="M6 20c1.4-5.2 5.2-10.4 12.2-14.4" />
          <path d="M18.2 5.6C12.4 5.4 8.2 8.2 7.5 13.6c4.9.8 9.2-2.2 10.7-8z" />
          <path d="M10.2 14.2c1.8.8 3.6 1 5.2.3" />
        </svg>
      )
    case 'month2':
      // Hand-drawn pantry spice jar
      return (
        <svg {...common}>
          <path d="M8.2 4.5h7.6" />
          <path d="M9.2 4.5v2.4h5.6V4.5" />
          <path d="M7.2 7.6c-1 .8-1.5 2-1.5 3.4v7.2c0 1.4 1 2.4 2.4 2.4h7.8c1.4 0 2.4-1 2.4-2.4V11c0-1.4-.5-2.6-1.5-3.4" />
          <path d="M8.8 13.2h6.4" />
          <path d="M9.6 16h4.8" />
        </svg>
      )
    case 'month3plus':
    default:
      // Hand-drawn mason jar with sparkle
      return (
        <svg {...common}>
          <path d="M7.5 5.2h9" />
          <path d="M8.6 5.2v2h6.8v-2" />
          <path d="M6.8 8.2h10.4c.9 0 1.5.7 1.5 1.6v8.4c0 1.3-1 2.3-2.3 2.3H7.6c-1.3 0-2.3-1-2.3-2.3V9.8c0-.9.6-1.6 1.5-1.6z" />
          <path d="M12 11.4v3.4" />
          <path d="M10.3 13.1h3.4" />
        </svg>
      )
  }
}

export function HandUnderline() {
  return (
    <svg
      className="expiry-hand-underline"
      viewBox="0 0 120 10"
      preserveAspectRatio="none"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M 2 7.2 C 26 2.8, 52 8.2, 78 4.8 C 95 2.6, 109 6.2, 118 4.4"
        stroke="#000000"
        strokeWidth="2.8"
        strokeLinecap="round"
      />
    </svg>
  )
}

export function HandCircle() {
  return (
    <svg
      className="expiry-hand-circle"
      viewBox="0 0 160 56"
      preserveAspectRatio="none"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M 118 9 C 84 3, 28 5, 11 21 C 1 31, 10 49, 64 51 C 116 53, 151 42, 153 24 C 155 10, 126 4, 86 6 C 58 7, 36 10, 21 15"
        stroke="#110907"
        strokeWidth="2.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M 124 9 C 149 15, 154 34, 132 44"
        stroke="#110907"
        strokeWidth="1.9"
        strokeLinecap="round"
        opacity="0.85"
      />
    </svg>
  )
}
