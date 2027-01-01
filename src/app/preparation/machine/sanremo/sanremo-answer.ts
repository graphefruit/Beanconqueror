import { computed, Injectable, signal } from '@angular/core';

import {
  readSanremoInfo,
  SanremoInfo,
} from '../../../../classes/preparationDevice/sanremo/sanremo-discovery';

/**
 * What a Sanremo YOU tells of itself: its name, its board and YOUmod. Only the
 * machine asked last counts, as one that is slow answers after the next.
 */
@Injectable()
export class SanremoAnswer {
  /** Undefined until it has answered. */
  public readonly info = signal<SanremoInfo | undefined>(undefined);
  /** The address that is asked now. */
  private readonly asked = signal<string | undefined>(undefined);
  public readonly isAsking = computed(() => this.asked() !== undefined);

  /** Another machine is taken: what the one before tells does not count any more. */
  public forget(): void {
    this.asked.set(undefined);
    this.info.set(undefined);
  }

  /** Resolves to its answer; undefined where that does not count. */
  public async ask(url: string): Promise<SanremoInfo | undefined> {
    if (this.asked() === url) {
      return undefined;
    }
    this.asked.set(url);
    const info = await readSanremoInfo(url);
    if (this.asked() !== url) {
      return undefined;
    }
    this.asked.set(undefined);
    this.info.set(info);
    return info;
  }
}
