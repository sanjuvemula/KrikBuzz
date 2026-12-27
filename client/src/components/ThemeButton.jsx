import { useState } from 'react';
import { isDark, setDark } from '../lib/theme.js';

// Shows a moon on the cream theme and a sun on the dark one.
export default function ThemeButton() {
  const [dark, chooseDark] = useState(isDark);
  return (
    <button
      type="button" className="outline theme" aria-label="Dark theme" aria-pressed={dark}
      title={dark ? 'Use the light theme' : 'Use the dark theme'} onClick={() => { setDark(!dark); chooseDark(!dark); }}
    >
      <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {dark
          ? <><circle cx="12" cy="12" r="4.5" /><path d="M12 1.5v2M12 20.5v2M1.5 12h2M20.5 12h2M4.6 4.6 6 6M18 18l1.4 1.4M4.6 19.4 6 18M18 6l1.4-1.4" /></>
          : <path d="M20.5 14.5A9 9 0 0 1 9.5 3.5a9 9 0 1 0 11 11Z" />}
      </svg>
    </button>
  );
}
