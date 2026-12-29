const PATHS = {
  chat: <path d="M5 5h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-8l-4 4v-4H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z" />,
  search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></>,
  bag: <><path d="M6 8h12l1 12H5z" /><path d="M9 8a3 3 0 0 1 6 0" /></>,
  person: <><circle cx="12" cy="8" r="4" /><path d="M4 20a8 8 0 0 1 16 0" /></>,
  next: <path d="m9 5 7 7-7 7" />,
  back: <path d="m15 5-7 7 7 7" />,
  down: <path d="m6 9 6 6 6-6" />,
  heart: <path d="M12 20S4 15 4 9.5A4.2 4.2 0 0 1 12 7.6a4.2 4.2 0 0 1 8 1.9C20 15 12 20 12 20z" />,
  change: <path d="M19 12a7 7 0 0 1-12.5 4.3M5 12a7 7 0 0 1 12.5-4.3M17.500 3.500v4.200h-4.200M6.500 20.500v-4.200h4.200" />,
  less: <path d="M5 12h14" />,
  undo: <path d="M8 4 4 8l4 4M4 8h10a6 6 0 0 1 0 12H8" />,
  move: <path d="m16 4 4 4-4 4M20 8H6M8 12l-4 4 4 4M4 16h14" />,
  remove: <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5" />,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  add: <path d="M12 5v14M5 12h14" />,
  skip: <path d="M5 6l6 6-6 6M13 6l6 6-6 6" />,
  check: <path d="M5 12.500l4.500 4.500L19 7.500" />,
  prepped: <path d="M4 15 15 4c3 1 5 4 5 7l-8 1-3 3zM4 15l3 3M4 20h16" />,
  dish: <path d="M3 11h18a9 9 0 0 1-6 8H9a9 9 0 0 1-6-8zM8 7c0-2 2-2 2-4M14 7c0-2 2-2 2-4" />,
  set: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M13 5v14M13 12h8" /></>,
  fresh: <path d="M4 17a8 8 0 0 1 16 0zM2 20h20M12 9V6" />,
};

export function Icon({ name, size = 20 }: { name: keyof typeof PATHS; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {PATHS[name]}
    </svg>
  );
}
