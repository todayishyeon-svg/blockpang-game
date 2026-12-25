import type { ReactNode } from 'react';

const SHAPES = {
  person: <><circle cx="12" cy="8" r="4" /><path d="M4.5 20.5c1-4 4-6 7.5-6s6.5 2 7.5 6" /></>,
  external: <path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  back: <path d="M15 5l-7 7 7 7" />,
  next: <path d="M9 6l6 6-6 6" />,
  pause: <path d="M9 6v12M15 6v12" />,
  check: <path d="M5 13l4.5 4.5L19 7" />,
  home: <path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z" />,
  share: <path d="M12 15V4M8 8l4-4 4 4M5 13v6h14v-6" />,
  shop: <path d="M5 9h14l1 11H4zM8.5 9V7a3.5 3.5 0 0 1 7 0v2" />,
  ranking: <path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4ZM7 6H4c0 3.5 1.5 5 3.5 5M17 6h3c0 3.5-1.5 5-3.5 5" />,
  settings: <><path d="M4 7h9M17 7h3M4 17h3M11 17h9" /><circle cx="15" cy="7" r="2.4" /><circle cx="9" cy="17" r="2.4" /></>,
  lock: <><rect x="5" y="11" width="14" height="9" rx="2.5" fill="currentColor" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></>,
  refresh: <path d="M20 5v5h-5M19.5 10a8 8 0 1 0 .5 4" />,
  more: <path d="M12 5.5v.01M12 12v.01M12 18.5v.01" />,
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof SHAPES;

export function Icon({ name, size = 22, stroke = 2.6 }: { name: IconName; size?: number; stroke?: number }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round">
      {SHAPES[name]}
    </svg>
  );
}
