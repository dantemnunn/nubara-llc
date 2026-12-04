import { deadlines, fromET, formatET, holidaysFor, isHoliday, businessMsBetween } from "../src/bizdays.js";
import assert from "node:assert/strict";
const f = (ms) => formatET(ms);
function check(label, [y,m,d,h,mi], due, refund, start) {
  const r = deadlines(fromET(y,m,d,h,mi));
  assert.equal(f(r.deliveryDue), due, label+" due");
  assert.equal(f(r.refundDeadline), refund, label+" refund");
  if (start) assert.equal(f(r.processingStart), start, label+" start");
  console.log("ok", label, "|", f(r.processingStart), "|", f(r.deliveryDue), "|", f(r.refundDeadline));
}
// Plan examples (week of Dec 7, 2026: Mon 7 .. Sun 13)
check("Wed 10am", [2026,12,9,10,0], "Thursday, December 10 by 4:00 PM ET", "Friday, December 11 by 12:00 PM ET", "Wednesday, December 9 by 10:00 AM ET");
check("Thu 2pm", [2026,12,10,14,0], "Friday, December 11 by 12:00 PM ET", "Monday, December 14 by 4:00 PM ET");
check("Fri 3pm after hours", [2026,12,11,15,0], "Tuesday, December 15 by 4:00 PM ET", "Wednesday, December 16 by 4:00 PM ET", "Monday, December 14 by 8:00 AM ET");
check("Sat 11am", [2026,12,12,11,0], "Tuesday, December 15 by 4:00 PM ET", "Wednesday, December 16 by 4:00 PM ET");
check("Mon 7am before open", [2026,12,14,7,0], "Tuesday, December 15 by 4:00 PM ET", "Wednesday, December 16 by 4:00 PM ET", "Monday, December 14 by 8:00 AM ET");
// Holidays: Thanksgiving week 2026 (Thu 26, Fri 27 off)
check("Wed before Thanksgiving 10am", [2026,11,25,10,0], "Monday, November 30 by 4:00 PM ET", "Tuesday, December 1 by 4:00 PM ET");
// Christmas Fri Dec 25 2026; Thu Dec 24 2pm
check("Christmas Eve 2pm", [2026,12,24,14,0], "Monday, December 28 by 4:00 PM ET", "Tuesday, December 29 by 4:00 PM ET");
// Observed: Jul 4 2026 Sat -> Fri Jul 3. Thu Jul 2 10am
check("Thu Jul 2 2026", [2026,7,2,10,0], "Monday, July 6 by 4:00 PM ET", "Tuesday, July 7 by 4:00 PM ET");
// New Year 2028 Sat -> observed Fri Dec 31 2027. Thu Dec 30 2027 10am
check("Thu Dec 30 2027", [2027,12,30,10,0], "Monday, January 3 by 4:00 PM ET", "Tuesday, January 4 by 4:00 PM ET");
// DST: Sunday Mar 8 2026 spring forward; purchase Fri Mar 6 1pm (after Fri close)
check("DST weekend", [2026,3,6,13,0], "Tuesday, March 10 by 4:00 PM ET", "Wednesday, March 11 by 4:00 PM ET", "Monday, March 9 by 8:00 AM ET");
// Juneteenth 2027 Sat -> Fri Jun 18; Thu Jun 17 2027 3pm
check("Juneteenth 2027", [2027,6,17,15,0], "Monday, June 21 by 4:00 PM ET", "Tuesday, June 22 by 4:00 PM ET");
assert.ok(isHoliday({y:2027,m:12,d:31}), "NY2028 observed");
// business ms
const two = businessMsBetween(fromET(2026,12,10,14,0), fromET(2026,12,11,12,0));
assert.equal(two/3600000, 6); console.log("ok business hours Thu2pm->Fri noon = 6h");
console.log(holidaysFor(2027).map(([n,c])=>n+" "+c.m+"/"+c.d).join("; "));

// ---- Policy v2 (approved Dec 4, 2026): internal 1 business day, customer promise 3, refund 5 ----
function check2(label, [y,m,d,h,mi], internal, promise, refund) {
  const r = deadlines(fromET(y,m,d,h,mi), "v2");
  assert.equal(f(r.internalDue), internal, label+" internal");
  assert.equal(f(r.deliveryDue), promise, label+" promise");
  assert.equal(f(r.refundDeadline), refund, label+" refund");
  console.log("ok v2", label, "|", f(r.internalDue), "|", f(r.deliveryDue), "|", f(r.refundDeadline));
}
check2("Wed 10am", [2026,12,9,10,0], "Thursday, December 10 by 4:00 PM ET", "Monday, December 14 by 4:00 PM ET", "Wednesday, December 16 by 4:00 PM ET");
check2("Fri 3pm after hours", [2026,12,11,15,0], "Tuesday, December 15 by 4:00 PM ET", "Thursday, December 17 by 4:00 PM ET", "Monday, December 21 by 4:00 PM ET");
check2("Wed before Thanksgiving", [2026,11,25,10,0], "Monday, November 30 by 4:00 PM ET", "Wednesday, December 2 by 4:00 PM ET", "Friday, December 4 by 12:00 PM ET");
check2("Christmas Eve 2pm", [2026,12,24,14,0], "Monday, December 28 by 4:00 PM ET", "Wednesday, December 30 by 4:00 PM ET", "Monday, January 4 by 4:00 PM ET");
// v1 still returns the original terms (internal = promise)
const v1 = deadlines(fromET(2026,12,9,10,0), "v1");
assert.equal(v1.internalDue, v1.deliveryDue); console.log("ok v1 unchanged: internal target = promise");
