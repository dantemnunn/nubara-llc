// NUBARA business-time rules (Eastern Time, automatic daylight saving).
// Hours: Mon–Thu 8:00–16:00, Fri 8:00–12:00. Closed weekends and company holidays.
// Holidays: New Year's Day, Memorial Day, Juneteenth, Independence Day, Labor Day,
// Thanksgiving, day after Thanksgiving, Christmas. Saturday -> observed Friday before,
// Sunday -> observed Monday after.

export const TZ = "America/New_York";
const OPEN_H = 8;
const CLOSE_H = { 1: 16, 2: 16, 3: 16, 4: 16, 5: 12 }; // Mon..Fri (JS getUTCDay numbering on a civil date)

// ---------- civil-date helpers (dates as {y,m,d}, m = 1..12) ----------
const civ = (y, m, d) => ({ y, m, d });
const toUTCdate = (c) => new Date(Date.UTC(c.y, c.m - 1, c.d));
const fromUTCdate = (dt) => civ(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
const addDays = (c, n) => { const t = toUTCdate(c); t.setUTCDate(t.getUTCDate() + n); return fromUTCdate(t); };
const weekday = (c) => toUTCdate(c).getUTCDay(); // 0 Sun .. 6 Sat
const key = (c) => `${c.y}-${String(c.m).padStart(2, "0")}-${String(c.d).padStart(2, "0")}`;

function nthWeekday(y, m, wd, n) {
  let c = civ(y, m, 1);
  c = addDays(c, (wd - weekday(c) + 7) % 7);
  return addDays(c, 7 * (n - 1));
}
function lastWeekday(y, m, wd) {
  let c = addDays(civ(m === 12 ? y + 1 : y, m === 12 ? 1 : m + 1, 1), -1);
  return addDays(c, -((weekday(c) - wd + 7) % 7));
}
function observed(c) {
  const w = weekday(c);
  return w === 6 ? addDays(c, -1) : w === 0 ? addDays(c, 1) : c;
}

const holidayCache = new Map();
export function holidaysFor(y) {
  if (holidayCache.has(y)) return holidayCache.get(y);
  const tg = nthWeekday(y, 11, 4, 4);
  const list = [
    ["New Year's Day", observed(civ(y, 1, 1))],
    ["Memorial Day", lastWeekday(y, 5, 1)],
    ["Juneteenth", observed(civ(y, 6, 19))],
    ["Independence Day", observed(civ(y, 7, 4))],
    ["Labor Day", nthWeekday(y, 9, 1, 1)],
    ["Thanksgiving Day", tg],
    ["Day after Thanksgiving", addDays(tg, 1)],
    ["Christmas Day", observed(civ(y, 12, 25))],
  ];
  holidayCache.set(y, list);
  return list;
}
// A civil date is a holiday if it is an observed holiday of its own year or of the next
// year (New Year's Day on a Saturday is observed Dec 31 of the year before).
export function isHoliday(c) {
  const k = key(c);
  return [c.y, c.y + 1].some((yy) => holidaysFor(yy).some(([, h]) => key(h) === k));
}
export function isBusinessDay(c) {
  const w = weekday(c);
  return w >= 1 && w <= 5 && !isHoliday(c);
}
function nextBusinessDay(c) { let n = addDays(c, 1); while (!isBusinessDay(n)) n = addDays(n, 1); return n; }

// ---------- Eastern Time <-> UTC ----------
const fmt = new Intl.DateTimeFormat("en-US", {
  timeZone: TZ, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", second: "2-digit",
});
export function toET(ms) {
  const p = Object.fromEntries(fmt.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return { y: +p.year, m: +p.month, d: +p.day, h: +p.hour, mi: +p.minute, s: +p.second };
}
// Wall-clock Eastern time -> UTC ms (handles EST/EDT automatically).
export function fromET(y, m, d, h = 0, mi = 0) {
  let guess = Date.UTC(y, m - 1, d, h, mi);
  for (let i = 0; i < 3; i++) {
    const e = toET(guess);
    const diff = Date.UTC(e.y, e.m - 1, e.d, e.h, e.mi) - Date.UTC(y, m - 1, d, h, mi);
    if (diff === 0) break;
    guess -= diff;
  }
  return guess;
}
const closeOf = (c) => fromET(c.y, c.m, c.d, CLOSE_H[weekday(c)], 0);
const openOf = (c) => fromET(c.y, c.m, c.d, OPEN_H, 0);

// ---------- the approved deadline rules ----------
// Processing starts at purchase time if inside business hours, else 8 AM next business day.
// Policy "v1" (original terms, honored for purchases before the switch):
//   internal target = customer promise = close of the 1st business day after processing starts;
//   refund deadline = close of the 2nd business day.
// Policy "v2" (approved Dec 4, 2026):
//   internal target = close of the 1st business day; customer promise ("2-3 business days")
//   = close of the 3rd business day; refund deadline = close of the 5th business day.
export const POLICY = {
  v1: { internal: 1, promise: 1, refund: 2 },
  v2: { internal: 1, promise: 3, refund: 5 },
};
const addBusinessDays = (c, n) => { for (let i = 0; i < n; i++) c = nextBusinessDay(c); return c; };
export function deadlines(purchasedMs, policy = "v1") {
  const P = POLICY[policy] || POLICY.v1;
  const e = toET(purchasedMs);
  const day = civ(e.y, e.m, e.d);
  let startDay, startMs;
  if (isBusinessDay(day) && purchasedMs >= openOf(day) && purchasedMs < closeOf(day)) {
    startDay = day; startMs = purchasedMs;
  } else {
    startDay = isBusinessDay(day) && purchasedMs < openOf(day) ? day : nextBusinessDay(day);
    startMs = openOf(startDay);
  }
  return {
    processingStart: startMs,
    internalDue: closeOf(addBusinessDays(startDay, P.internal)),
    deliveryDue: closeOf(addBusinessDays(startDay, P.promise)),   // what the customer is promised
    refundDeadline: closeOf(addBusinessDays(startDay, P.refund)),
  };
}

// Business milliseconds remaining between now and a deadline (for "at risk" alerts).
export function businessMsBetween(fromMs, toMs) {
  if (toMs <= fromMs) return 0;
  let total = 0;
  let e = toET(fromMs);
  let c = civ(e.y, e.m, e.d);
  for (let i = 0; i < 30 && openOf(c) < toMs; i++, c = addDays(c, 1)) {
    if (!isBusinessDay(c)) continue;
    const a = Math.max(openOf(c), fromMs), b = Math.min(closeOf(c), toMs);
    if (b > a) total += b - a;
  }
  return total;
}

export function isBusinessMoment(ms) {
  const e = toET(ms); const c = civ(e.y, e.m, e.d);
  return isBusinessDay(c) && ms >= openOf(c) && ms < closeOf(c);
}

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
// "Tuesday, December 8 by 4:00 PM ET"
export function formatET(ms) {
  const e = toET(ms);
  const c = civ(e.y, e.m, e.d);
  const h12 = ((e.h + 11) % 12) + 1;
  return `${DAYS[weekday(c)]}, ${MONTHS[e.m - 1]} ${e.d} by ${h12}:${String(e.mi).padStart(2, "0")} ${e.h < 12 ? "AM" : "PM"} ET`;
}
export const etDateKey = (ms) => { const e = toET(ms); return key(civ(e.y, e.m, e.d)); };
export const etHour = (ms) => toET(ms).h;
