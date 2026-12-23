// Checks used on everything the AI writes.
const WORDS = {
  two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
  hundred: 100, century: 100, 'half-century': 50, double: 2, triple: 3, 'hat-trick': 3,
};
const WORD_PATTERN = new RegExp(`\\b(${Object.keys(WORDS).sort((a, b) => b.length - a.length).join('|')})(?:es|s)?\\b`, 'gi');

// Finds every number in a text, written as digits or as a word.
// "one" is left out because "that one" and "one of" are not counts.
export function numbersIn(text) {
  const digits = text.match(/\d+(?:\.\d+)?/g) ?? [];
  const words = [...text.matchAll(WORD_PATTERN)].map(([, word]) => String(WORDS[word.toLowerCase()]));
  return [...digits, ...words];
}

export function onlyUsesNumbersFrom(text, facts) {
  const allowed = new Set(numbersIn(facts));
  return numbersIn(text).every((number) => allowed.has(number));
}

// The AI has read about real cricket, so real names could slip in.
const REAL_PLAYERS = /\b(kohli|virat|rohit|sharma|dhoni|sachin|tendulkar|bumrah|jadeja|ashwin|pandya|hardik|rahul|pant|siraj|shami|sehwag|yuvraj|gavaskar|kapil|dravid|ganguly|kumble|raina|warner|smith|root|stokes|gayle|warne|lara|abd|villiers|babar|afridi|akhtar|malinga|starc|cummins|maxwell)\b/i;
export const hasRealPlayer = (text) => REAL_PLAYERS.test(text);

// A capital letter inside a sentence means a name, and every name must come from the facts.
export function onlyUsesNamesFrom(text, facts) {
  const names = [...text.matchAll(/(?<![.!?]\s|^)\b[A-Z][\p{L}]+/gu)].map(([name]) => name);
  return !hasRealPlayer(text) && names.every((name) => facts.includes(name));
}
