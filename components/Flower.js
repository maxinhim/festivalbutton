export default function Flower({ size = 52 }) {
  return (
    <svg viewBox="0 0 52 52" width={size} height={size} aria-hidden="true" style={{ flex: 'none' }}>
      <g fill="#ff7eb0">
        <circle cx="26" cy="13" r="10" />
        <circle cx="38.4" cy="22" r="10" />
        <circle cx="33.6" cy="36.5" r="10" />
        <circle cx="18.4" cy="36.5" r="10" />
        <circle cx="13.6" cy="22" r="10" />
      </g>
      <circle cx="26" cy="26" r="8" fill="#ffd36e" />
    </svg>
  );
}
