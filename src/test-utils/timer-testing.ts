import type { Observable } from 'rxjs';

/** What both timers of the brew form offer it. */
interface TickingTimer {
  readonly timerTicked: Observable<unknown>;
  getSeconds(): number;
  getMilliseconds(): number;
}

/** What a timer held when it told the form, and how many ms after the recording began. */
export type RecordedTick = [at: number, seconds: number, milliseconds: number];

/** Records from now on what `timer` holds each time it tells the form. */
export function recordTicks(timer: TickingTimer): RecordedTick[] {
  const begin = Date.now();
  const ticks: RecordedTick[] = [];
  timer.timerTicked.subscribe(() =>
    ticks.push([
      Date.now() - begin,
      timer.getSeconds(),
      timer.getMilliseconds(),
    ]),
  );
  return ticks;
}

/** The time dialog of the timers, in which the user picks the time `picked` gives. */
export function timeDialog(picked: () => string) {
  const modal = {
    present: () => Promise.resolve(),
    onWillDismiss: () =>
      Promise.resolve({ data: { displayingTime: picked() } }),
  };
  return { create: () => Promise.resolve(modal) };
}
