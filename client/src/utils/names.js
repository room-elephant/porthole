const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'accent' });

/** Orders names A–Z, ignoring case and with numbers by value: `worker-2` before `Worker-10`. */
export const compareNames = (a, b) => collator.compare(a, b);

/** The same order, but only identical names are equal, so the result never depends on the input's order. */
export const compareNamesExactly = (a, b) => {
  const order = compareNames(a, b);
  if (order !== 0 || a === b) return order;
  return a < b ? -1 : 1;
};
