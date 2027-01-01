// The app itself, which main.tsx brings once the boot screen is drawn. Its styles come with it, so
// that the boot screen does not wait for them either.
import '@fontsource/ibm-plex-sans/400.css';
import '@fontsource/ibm-plex-sans/500.css';
// Titles and buttons are 600: without its face the browser thickens 500 itself, blurred.
import '@fontsource/ibm-plex-sans/600.css';
import '@fontsource/jetbrains-mono/400.css';
import '@fontsource/jetbrains-mono/400-italic.css';
import '@fontsource/jetbrains-mono/700.css';
// Bold in a note in dark mode.
import '@fontsource/jetbrains-mono/800.css';
import './styles.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { backFromRenewing, prepareSignIn } from './cloud';
import { startDesktopUpdates } from './desktopUpdate';
import { applyClock, applyLanguage, applyNumbers, applySize, applyTheme, isPhone, keepTyping, loadMode, loadTheme, onTurn, shadeOfMode, systemShade } from './device';
import { openingBegins } from './opening';
import { prepareCalendars } from './calendars';
import { installChunkErrorListener } from './LazyBoundary';
import { startWebApp } from './pwa';
import { listenForCodes } from './servers';
import { keptConnection } from './sync';

// The opening's log begins as soon as the page's code runs: how long the code took to come, and
// how long the page was at Microsoft when it comes back from renewing the sign-in.
openingBegins(backFromRenewing());

// The theme, the size and the language this device keeps are set before the app is drawn, so
// that its first frame is already right.
applyLanguage();
applyClock();
applyNumbers();
applyTheme(loadTheme(), shadeOfMode(loadMode(), systemShade()));
applySize();
onTurn(applySize);
// No field corrects what is typed, on any device.
keepTyping();
installChunkErrorListener();
listenForCodes();

// In the browser, a sign-in that went to Microsoft is finished first, or an old one renewed, in
// which case the page leaves before anything is drawn. Then a new version that waits on the
// device is gone over to, before the app draws and syncs anything (design/sync-gate.md 2).
// Outlook's and Google's sign-ins are their own and are taken first, so that OneDrive's does not take their return.
// Load 12k lines of phone.css only on phone devices so desktop/web never parses mobile CSS. The calls' styles
// come after it, as some of them go over the phone's; should either not load, the app is drawn all the same.
const styles = (isPhone() ? import('./phone.css') : Promise.resolve()).then(() => import('./calls/calls.css')).catch(() => undefined);
const connection = keptConnection();
void prepareCalendars()
  .then((stay) => stay && prepareSignIn(connection && connection.account.email))
  .then(async (stay) => {
    if (!stay || !(await startWebApp())) return;
    await styles;
    createRoot(document.getElementById('root')!).render(
      <StrictMode>
        <App />
      </StrictMode>,
    );
    startDesktopUpdates();
  });
