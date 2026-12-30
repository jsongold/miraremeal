const PATHS = {
  /** An inbox, for what the app sends */
  chat: <path d="M4 13 6.500 5h11L20 13v6H4zM4 13h5a3 3 0 0 0 6 0h5" />,
  good: <path d="M7 11v9H4v-9zM7 11l4-7c1.600 0 2.600 1 2.200 2.600L12.500 10H18a2 2 0 0 1 2 2.300l-1 6A2 2 0 0 1 17 20H7" />,
  bad: <path d="M17 13V4h3v9zM17 13l-4 7c-1.600 0-2.600-1-2.200-2.600L11.500 14H6a2 2 0 0 1-2-2.300l1-6A2 2 0 0 1 7 4h10" />,
  search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></>,
  bag: <><path d="M6 8h12l1 12H5z" /><path d="M9 8a3 3 0 0 1 6 0" /></>,
  person: <><circle cx="12" cy="8" r="4" /><path d="M4 20a8 8 0 0 1 16 0" /></>,
  arrow: <path d="M20 12H4M11 5l-7 7 7 7" />,
  forward: <path d="M4 12h16M13 5l7 7-7 7" />,
  clock: <><circle cx="12" cy="12" r="8.500" /><path d="M12 7v5l3 2" /></>,
  calendar: <><rect x="4" y="5" width="16" height="15" rx="2" /><path d="M4 10h16M8 3v4M16 3v4" /></>,
  filter: <path d="M4 7h9M17 7h3M4 17h3M11 17h9M15 4.500v5M9 14.500v5" />,
  truck: <><path d="M3 6h11v10H3zM14 10h4l3 3v3h-7z" /><circle cx="7.500" cy="17.500" r="2" /><circle cx="17.500" cy="17.500" r="2" /></>,
  shop: <path d="M4 10v10h16V10M3 10l2-6h14l2 6zM10 20v-6h4v6" />,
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
