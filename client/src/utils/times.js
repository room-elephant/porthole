const timeOf = date => date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
const dayOf = date => date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
const isSameDay = (date, other) => date.toDateString() === other.toDateString();

/** A moment after "since", in the browser's time zone: "13:40" today, "31 Dec, 13:40" on another day. */
export const sinceTime = (iso, now = new Date()) => {
  const date = new Date(iso);
  return isSameDay(date, now) ? timeOf(date) : `${dayOf(date)}, ${timeOf(date)}`;
};

/** A moment after "checked", in the browser's time zone: "today at 14:02" or "31 Dec at 14:02". */
export const checkedTime = (iso, now = new Date()) => {
  const date = new Date(iso);
  return `${isSameDay(date, now) ? 'today' : dayOf(date)} at ${timeOf(date)}`;
};
