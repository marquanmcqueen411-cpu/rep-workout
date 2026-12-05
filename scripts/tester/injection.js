// Tester edition: the weekly health-tracker is not part of this build.
export function initInjection() {}
export function injDueDay() { return false; }
export function injectionOn() { return null; }
export function injLine() { return null; }
export function injectionStatus() { return { status: 'off', lastDue: null, nextDue: null, last: null, daysSinceDue: 0 }; }
export function injectionTodayCard() { return ''; }
export function injectionDailyCard() { return ''; }
export function injectionSuppBlock() { return ''; }
export function injectionSettings() { return ''; }
export function injectionCheckinLines() { return []; }
export const injectionActs = {};
export const injectionChanges = {};

/** Tester build: no change-week handling. */
export function rxChangeDate() { return null; }
