// A meeting's guest page (design/calls.md 3.6, 8.9), which main.tsx brings for /meet in place of
// the app: no account, none of the app's code, only the call and the door.
import '@fontsource/ibm-plex-sans/400.css';
import '@fontsource/ibm-plex-sans/500.css';
import '@fontsource/ibm-plex-sans/600.css';
import '@fontsource/jetbrains-mono/400.css';
import '../styles.css';
import '../calls/calls.css';
import './meet.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { paletteOf, shadeOf, themeById } from '../themes';
import { askBeforeLeaving } from './guest';
import { GuestMeeting } from './GuestMeeting';

// The default theme, on the device's light or dark side; nothing of it is kept for the app.
const theme = themeById('');
const shade = shadeOf(theme, window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
const palette = paletteOf(theme, shade);
const root = document.documentElement;
root.dataset.theme = shade;
for (const [name, colour] of Object.entries(palette)) root.style.setProperty(`--sl-${name}`, colour);
root.style.background = palette.bg;
document.querySelector('meta[name="theme-color"]')?.setAttribute('content', palette.bg);
document.getElementById('boot')?.remove();

askBeforeLeaving();
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <GuestMeeting />
  </StrictMode>,
);
