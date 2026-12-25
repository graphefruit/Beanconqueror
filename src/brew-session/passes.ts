/**
 * A pass is all that one reading, one tick or one tap sets off before control goes back,
 * however many parts of the brew take part and however deep one sets off the next: a stop in a
 * tick in a reading is still one.
 *
 * What there is to tell of it waits for its end. By then the devices were told, the values are
 * recorded, and whoever listens finds the brew whole. Whoever listens may ask for anything: that
 * waits as well, and is a pass of its own.
 */
export class Passes {
  private depth = 0;
  private isTelling = false;
  private readonly toTell: (() => void)[] = [];
  private readonly toDo: (() => void)[] = [];
  private isOver = false;

  /** Does `work` as a pass, or as a part of the one that goes on. */
  public run<T>(work: () => T): T {
    this.depth++;
    try {
      return work();
    } finally {
      this.depth--;
      this.finish();
    }
  }

  /** At the end of the pass, in the order in which things happen; outside of one at once. */
  public tell(news: () => void): void {
    if (!this.isOver) {
      this.toTell.push(news);
      this.finish();
    }
  }

  /**
   * In the middle of the pass, for what has to be known before the devices are told. What has
   * happened before it goes first.
   */
  public tellNow(news: () => void): void {
    if (!this.isOver) {
      this.toTell.push(news);
      this.tellFirst(this.toTell.length);
    }
  }

  /** Once all that goes on is through and told, as a pass of its own. */
  public next(work: () => void): void {
    if (!this.isOver) {
      this.toDo.push(work);
      this.finish();
    }
  }

  /** Nobody is told anything any more, and nothing that waits is done. */
  public end(): void {
    this.isOver = true;
    this.toTell.length = 0;
    this.toDo.length = 0;
  }

  private finish(): void {
    if (this.depth > 0 || this.isTelling) {
      return;
    }
    while (this.toTell.length > 0) {
      this.tellFirst(this.toTell.length);
    }
    const work = this.toDo.shift();
    if (work) {
      // With its end comes the next one that waits.
      this.run(work);
    }
  }

  /** What comes in while somebody listens waits for its turn. */
  private tellFirst(count: number): void {
    if (this.isTelling) {
      return;
    }
    this.isTelling = true;
    try {
      for (let told = 0; told < count; told++) {
        this.toTell.shift()?.();
      }
    } finally {
      this.isTelling = false;
    }
  }
}
