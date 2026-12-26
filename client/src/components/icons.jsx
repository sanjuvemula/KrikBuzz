// Small line icons. A whole icon library would be more code than the rest of this page.
const Icon = ({ children }) => (
  <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
);

export const Headphones = () => (
  <Icon><path d="M4 15v-3a8 8 0 0 1 16 0v3" /><rect x="3" y="14" width="4" height="6" rx="1.5" /><rect x="17" y="14" width="4" height="6" rx="1.5" /></Icon>
);

export const Share = () => (
  <Icon><circle cx="18" cy="5" r="3" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="19" r="3" /><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4" /></Icon>
);

export const Bell = () => <Icon><path d="M6 9a6 6 0 0 1 12 0c0 6 2.5 7 2.5 7h-17S6 15 6 9M10 20h4" /></Icon>;

export const TAB_ICONS = {
  live: <Icon><circle cx="12" cy="12" r="9" /><path d="M8.500 4c3 5 3 11 0 16M15.500 4c-3 5-3 11 0 16" /></Icon>,
  scorecard: <Icon><path d="M4 20V10M10 20V4M16 20v-7M21 20H3" /></Icon>,
  predict: <Icon><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1" /></Icon>,
  chat: <Icon><path d="M4 5h16v11H11l-5 4v-4H4z" /></Icon>,
  ask: <Icon><path d="M9 9a3 3 0 1 1 4.500 2.600c-1 .6-1.500 1.200-1.500 2.400M12 17.500v.1" /><circle cx="12" cy="12" r="9" /></Icon>,
};
