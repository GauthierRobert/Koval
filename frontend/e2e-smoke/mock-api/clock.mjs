/**
 * Pins "today" of the smoke suite to the Wednesday of the current week.
 *
 * The fixtures are dated relative to today (yesterday's missed workout, the club
 * session, ...), and the calendar shows the current Monday-to-Sunday week: on a
 * Monday "yesterday" falls in the previous week and the calendar tests find
 * nothing. Moving the clock to Wednesday keeps every fixture the calendar tests
 * use inside the visible week, whatever the real day.
 *
 * Imported first by server.mjs, so every `new Date()` / `Date.now()` of the mock
 * is shifted. The test browser gets the same shift from e2e-smoke/fixtures.ts
 * (keep `wednesdayShiftMs` there in step).
 */
const DAY = 86400e3;

/** Milliseconds to add to the real clock to land on this week's Wednesday. */
export function wednesdayShiftMs(now = new Date()) {
  return (3 - now.getDay()) * DAY; // getDay: 0 = Sunday ... 3 = Wednesday
}

/** Replaces the global Date with one running `offsetMs` ahead of the real clock. */
export function installDateShift(offsetMs) {
  if (!offsetMs) return;
  const RealDate = Date;
  class ShiftedDate extends RealDate {
    constructor(...args) {
      if (args.length === 0) super(RealDate.now() + offsetMs);
      else super(...args);
    }
    static now() {
      return RealDate.now() + offsetMs;
    }
  }
  globalThis.Date = ShiftedDate;
}

installDateShift(wednesdayShiftMs());
