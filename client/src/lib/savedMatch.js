// Keeps the last score on the phone, so the scorecard still opens with no internet.
const KEY = 'krikbuzz-last-match';

export function saveMatch(match, balls) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ match, balls, savedAt: Date.now() }));
  } catch {
    // Storage is full or turned off. The live match works without it.
  }
}

function read(getText) {
  try {
    const saved = JSON.parse(getText());
    return saved?.balls?.length ? saved : null;
  } catch {
    return null;
  }
}

// The score to show before we are connected: the one the server put inside the page, or the
// one saved on this phone. Offline, the page itself can be old, so the newer one wins.
export function firstScore() {
  const inPage = read(() => document.getElementById('first-score')?.textContent ?? null);
  const onPhone = read(() => localStorage.getItem(KEY));
  if (!inPage || !onPhone) return inPage ?? onPhone;
  return onPhone.savedAt > inPage.savedAt ? onPhone : inPage;
}
