import { effect, linkedSignal, untracked, type Signal } from '@angular/core';

import type { FlowSeriesBuffer } from '../../graph/flow-series-buffer';

/**
 * Another number whenever a shot was loaded into a buffer or thrown away, and
 * never for a sample, of which a brew has thousands. Call it in an injection
 * context.
 */
export function bufferContent(
  buffer: Signal<FlowSeriesBuffer | null>,
): Signal<number | undefined> {
  const content = linkedSignal(() => buffer()?.generation);
  effect((onCleanup) => {
    const watched = buffer();
    const look = (): void => {
      if (watched.generation !== untracked(content)) {
        content.set(watched.generation);
      }
    };
    if (watched) {
      look();
      onCleanup(watched.onChange(look));
    }
  });
  return content.asReadonly();
}
