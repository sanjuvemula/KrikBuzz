// Keeps the last score on the phone, so the scorecard still opens with no internet.
const KEY = 'krikbuzz-last-match';

export function saveMatch(match, balls) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ match, balls, savedAt: Date.now() }));
  } catch {
    // Storage is full or turned off. The live match works without it.
  }
}

export function loadMatch() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    return saved?.balls?.length ? saved : null;
  } catch {
    return null;
  }
}
