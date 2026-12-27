/** Timeouts and intervals that can all be cleared at once, as a connection ends. */
export type TimerHandle = ReturnType<typeof setTimeout>;

export class Scheduler {
  private readonly timeouts = new Set<TimerHandle>();
  private readonly intervals = new Set<TimerHandle>();

  /** Runs `task` once after `ms`. */
  public after(ms: number, task: () => void): TimerHandle {
    const handle = setTimeout(() => {
      this.timeouts.delete(handle);
      task();
    }, ms);
    this.timeouts.add(handle);
    return handle;
  }

  /** Runs `task` every `ms`. */
  public every(ms: number, task: () => void): TimerHandle {
    const handle = setInterval(task, ms);
    this.intervals.add(handle);
    return handle;
  }

  /** Stops an interval started with `every`. */
  public cancel(handle: TimerHandle | null): void {
    if (handle !== null && this.intervals.delete(handle)) {
      clearInterval(handle);
    }
  }

  /** Stops every timeout and interval that has not run or ended yet. */
  public clear(): void {
    this.timeouts.forEach((handle) => clearTimeout(handle));
    this.intervals.forEach((handle) => clearInterval(handle));
    this.timeouts.clear();
    this.intervals.clear();
  }
}
