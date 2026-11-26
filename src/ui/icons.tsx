import type { ReactNode } from "react";

const I = ({ children, size = 16, fill = "none" }: { children: ReactNode; size?: number; fill?: string }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill={fill} stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
);

export const Icon = {
  pin: (on = false) => <I fill={on ? "currentColor" : "none"}><path d="M9 4h6l-1 6 4 4H6l4-4z" /><path d="M12 14v6" fill="none" /></I>,
  panelLeft: () => <I><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M9 4v16" /></I>,
  panelRight: () => <I><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M15 4v16" /></I>,
  plus: () => <I><path d="M12 5v14M5 12h14" /></I>,
  more: () => <I fill="currentColor"><circle cx="5" cy="12" r="1.6" /><circle cx="12" cy="12" r="1.6" /><circle cx="19" cy="12" r="1.6" /></I>,
  page: () => <I><path d="M6 3h9l4 4v14H6z" /><path d="M14 3v5h5" /></I>,
  menu: () => <I size={20}><path d="M4 7h16M4 12h16M4 17h16" /></I>,
  gear: () => <I><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></I>,
  close: () => <I><path d="M6 6l12 12M18 6 6 18" /></I>,
  lock: () => <I><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></I>,
  cloud: () => <I><path d="M7 18a4.5 4.5 0 0 1-.6-9A6 6 0 0 1 18 8.5a4 4 0 0 1-.5 9.5z" /></I>,
  help: () => <I size={18}><circle cx="12" cy="12" r="9" /><path d="M9.6 9.3a2.5 2.5 0 0 1 4.8.9c0 1.7-2.4 2.2-2.4 3.6" /><path d="M12 17.2v.1" /></I>,
  star: (on = false) => <I fill={on ? "currentColor" : "none"}><path d="m12 3.5 2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z" /></I>,
  pages: () => <I><path d="M8 3h8l4 4v12H8z" /><path d="M4 7v14h12" /></I>,
  todo: () => <I><rect x="3" y="4" width="6" height="6" rx="1" /><path d="m4.5 7 1.2 1.2L8 6" /><path d="M13 7h8M13 17h8" /><rect x="3" y="14" width="6" height="6" rx="1" /></I>,
  cloudOff: () => <I><path d="M7 18a4.5 4.5 0 0 1-.6-9A6 6 0 0 1 18 8.5a4 4 0 0 1-.5 9.5z" /><path d="M12 11v4M12 17.5v.1" /></I>,
  trash: () => <I><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /></I>,
  book: () => <I><path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z" /><path d="M5 17a3 3 0 0 1 3-3h11" /></I>,
  tab: () => <I><path d="M3 20V9a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v8" /></I>,
  back: () => <I><path d="m15 18-6-6 6-6" /></I>,
  forward: () => <I><path d="m9 18 6-6-6-6" /></I>,
  search: () => <I><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></I>,
  newPage: () => <I><path d="M6 3h9l4 4v14H6z" /><path d="M14 3v5h5M12.5 11v6M9.5 14h6" /></I>,
  archive: () => <I><rect x="3" y="4" width="18" height="5" rx="1" /><path d="M5 9v10h14V9M10 13h4" /></I>,
  home: () => <I><path d="M3 11 12 4l9 7v9h-6v-6H9v6H3z" /></I>
};

export const Caret = ({ open }: { open: boolean }) => (
  <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3} aria-hidden="true" style={{ transform: open ? "rotate(90deg)" : "none", transition: "transform .15s" }}>
    <path d="m9 6 6 6-6 6" />
  </svg>
);

export const Logo = ({ size = 22 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" rx="14" style={{ fill: "var(--logo, #B46A72)" }} /><rect x="16" y="14" width="30" height="36" rx="4" fill="#FFFAF3" /><rect x="16" y="14" width="6" height="36" rx="2" fill="#F2D5DC" /><rect x="27" y="23" width="14" height="3" rx="1.5" style={{ fill: "var(--logo, #B46A72)" }} /><rect x="27" y="30" width="11" height="3" rx="1.5" fill="#907AA9" /></svg>
);
