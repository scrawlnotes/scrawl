// Scrawl moved to scrawlwork.com (design/mockups.html, Scrawl taşındı). A browser keeps the notes
// of each address apart, so at the one before whoever has something in it sees a strip with the new
// address, and whoever has nothing goes there at once. All of this goes with the old address.
// The page's first script reads it (main.tsx), so it brings nothing else along.

const OLD_HOME = 'https://app.scrawlnotes.com';
export const NEW_HOME = 'https://app.scrawlwork.com';

const onHomeScreen = () => window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;

/** The app is open at the address before. */
export const atOldHome = location.origin === OLD_HOME;

// The app takes an invite, a code or a conversation off the address as it starts; the new address is given them too.
const after = location.href.slice(location.origin.length);

/** Goes to the new address, with what this one was opened with. */
export const goToNewHome = () => location.replace(NEW_HOME + after);

/** Nothing of the app was ever kept here, or it is a meeting's guest page, which keeps nothing: the new address, before anything loads. */
export function leavesAtOnce(): boolean {
  if (!atOldHome) return false;
  if (location.pathname === '/meet') return true;
  try {
    return !onHomeScreen() && localStorage.length === 0;
  } catch {
    return false;
  }
}

/** Whether someone with nothing written and no sign-in goes too: not from the Home Screen, where another address opens over the app. */
export const mayLeave = () => !onHomeScreen() && !localStorage.getItem('scrawl.googleAccount') && !localStorage.getItem('scrawl.outlookAccount');
