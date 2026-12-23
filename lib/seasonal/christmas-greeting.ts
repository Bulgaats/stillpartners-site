/**
 * Seasonal homepage greeting window.
 * Perth (Australia/Perth) is UTC+8 all year with no daylight saving, so the
 * cut-off is written with an explicit +08:00 offset.
 * The greeting shows until the end of 25 December 2026 Perth time and
 * stops showing from 26 December 2026 00:00 Perth time.
 */
export const CHRISTMAS_GREETING_ENDS_AT = "2026-12-26T00:00:00+08:00";

export function isChristmasGreetingActive(now: Date = new Date()): boolean {
  return now.getTime() < Date.parse(CHRISTMAS_GREETING_ENDS_AT);
}
