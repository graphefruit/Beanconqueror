/**
 * Fixed start time for tests that freeze the clock before `page.goto`: 9:00
 * in the time zone the tests run the browser in, whatever zone the machine
 * that runs them is in. A module of its own, so that the helpers importing
 * one another (brew form, brew list, beans) never read it before it is set.
 */
export const BREW_TEST_START = new Date('2026-03-01T09:00:00+01:00');
