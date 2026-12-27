// Decides which changes of a page belong to one undo step.
// Typing arrives letter by letter, so small changes in the same place shortly after each other are one step.
export function sizeOfChange(a, b) {
  if (a === b) return 0;
  const max = Math.min(a.length, b.length);
  let start = 0, end = 0;
  while (start < max && a[start] === b[start]) start++;
  while (end < max - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
  return Math.max(a.length, b.length) - start - end;
}
const PAUSE = 800, LONGEST = 5000, SMALL = 8;

export class History {
  constructor() { this.clear(); }
  clear() { this.past = []; this.future = []; this.typing = false; this.began = this.last = -Infinity; }
  // Called with the page before and after a change.
  add(before, after, now = Date.now()) {
    const size = sizeOfChange(JSON.stringify(before), JSON.stringify(after));
    if (!size) return;
    // Within a tenth of a second it is the app finishing what the click began.
    // Typing in a box that was just added is its own step.
    const finishing = now - this.last < 100;
    const same = this.past.length && !this.future.length && (finishing || (this.typing && size <= SMALL && now - this.last < PAUSE && now - this.began < LONGEST));
    if (!same) { this.past = [...this.past.slice(-199), before]; this.began = now; this.typing = size <= SMALL; }
    this.future = [];
    this.last = now;
  }
  undo(current) { return this.go(this.past, this.future, current); }
  redo(current) { return this.go(this.future, this.past, current); }
  go(from, to, current) {
    if (!from.length) return null;
    to.push(current);
    this.last = -Infinity;
    return from.pop();
  }
}
