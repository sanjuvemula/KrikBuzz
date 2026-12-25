// Free AI plans allow a fixed number of requests a day. Commentary and summaries may only
// use this many, so there is always something left for fans who chat and ask questions.
export function createBudget(perDay, now = () => new Date()) {
  let day = '';
  let used = 0;
  return {
    spend() {
      const today = now().toISOString().slice(0, 10);
      if (today !== day) {
        day = today;
        used = 0;
      }
      if (used >= perDay) return false;
      used += 1;
      return true;
    },
  };
}
