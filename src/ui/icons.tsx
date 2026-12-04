/** Small line icons so the UI does not depend on emoji fonts. */

type IconProps = { size?: number };

function frame(size: number) {
  return {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };
}

export function PenIcon({ size = 20 }: IconProps) {
  return (
    <svg {...frame(size)}>
      <path d="M4 20l4-1 9.4-9.4a2.1 2.1 0 0 0-3-3L5 16l-1 4Z" />
      <path d="M13.5 6.6l3 3" />
    </svg>
  );
}

export function EraserIcon({ size = 20 }: IconProps) {
  return (
    <svg {...frame(size)}>
      <path d="M4.6 15.4l7-7a2 2 0 0 1 2.8 0l2.2 2.2a2 2 0 0 1 0 2.8L11.2 19H7.4l-2.8-2.8a.9.9 0 0 1 0-.8Z" />
      <path d="M8 19h11" />
    </svg>
  );
}

export function FillIcon({ size = 20 }: IconProps) {
  return (
    <svg {...frame(size)}>
      <path d="M6.2 10.4 12.6 4l7 7-6.4 6.4a2 2 0 0 1-2.8 0l-4.2-4.2a2 2 0 0 1 0-2.8Z" />
      <path d="M5.4 14.5 10 19" />
      <path d="M19.4 15.2c.9 1.2 1.6 2.3 1.6 3.1a1.6 1.6 0 0 1-3.2 0c0-.8.7-1.9 1.6-3.1Z" />
    </svg>
  );
}

export function UndoIcon({ size = 18 }: IconProps) {
  return (
    <svg {...frame(size)}>
      <path d="M9 5 4 10l5 5" />
      <path d="M4 10h9a5 5 0 0 1 0 10h-4" />
    </svg>
  );
}

export function RedoIcon({ size = 18 }: IconProps) {
  return (
    <svg {...frame(size)}>
      <path d="m15 5 5 5-5 5" />
      <path d="M20 10h-9a5 5 0 0 0 0 10h4" />
    </svg>
  );
}

export function ExportIcon({ size = 18 }: IconProps) {
  return (
    <svg {...frame(size)}>
      <path d="M12 3v11" />
      <path d="m8 7 4-4 4 4" />
      <path d="M5 15v3.2A1.8 1.8 0 0 0 6.8 20h10.4a1.8 1.8 0 0 0 1.8-1.8V15" />
    </svg>
  );
}

export function TrashIcon({ size = 16 }: IconProps) {
  return (
    <svg {...frame(size)}>
      <path d="M4 7h16" />
      <path d="M9 7V5.2A1.2 1.2 0 0 1 10.2 4h3.6A1.2 1.2 0 0 1 15 5.2V7" />
      <path d="M6.5 7l.8 11.2A1.8 1.8 0 0 0 9.1 20h5.8a1.8 1.8 0 0 0 1.8-1.8L17.5 7" />
      <path d="M10.5 11v5M13.5 11v5" />
    </svg>
  );
}

export function SettingsIcon({ size = 19 }: IconProps) {
  return (
    <svg {...frame(size)}>
      <path d="M4 7h9M17 7h3M4 17h3M11 17h9" />
      <circle cx="15" cy="7" r="2.2" />
      <circle cx="9" cy="17" r="2.2" />
    </svg>
  );
}

export function DropperIcon({ size = 20 }: IconProps) {
  return (
    <svg {...frame(size)}>
      <path d="m13.4 5.6 5 5" />
      <path d="M15.2 3.8a2.2 2.2 0 0 1 3.1 0l1.9 1.9a2.2 2.2 0 0 1 0 3.1l-2 2-5-5 2-2Z" />
      <path d="m13.2 8.6-7 7-.9 3.3 3.3-.9 7-7" />
    </svg>
  );
}

export function SearchIcon({ size = 17 }: IconProps) {
  return (
    <svg {...frame(size)}>
      <circle cx="11" cy="11" r="6.2" />
      <path d="m16 16 4 4" />
    </svg>
  );
}

export function BrandMark({ size = 22 }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <circle cx="6.2" cy="6.4" r="3.1" fill="currentColor" stroke="none" />
      <circle cx="17.8" cy="6.4" r="3.1" fill="currentColor" stroke="none" />
      <circle cx="12" cy="13" r="7.6" />
      <circle cx="9.4" cy="11.4" r="2" fill="currentColor" stroke="none" />
      <circle cx="14.6" cy="11.4" r="2" fill="currentColor" stroke="none" />
      <path d="M10.8 16.4c.8.7 1.6.7 2.4 0" />
    </svg>
  );
}
