import { computed, effect, inject } from '@angular/core';

import { UIHelper } from '../../services/uiHelper';

/**
 * Keeps the screen on as long as the page is open and `isWanted`. One page can lie over another,
 * so each lets go of its own. Call in an injection context.
 */
export function injectScreenOn(isWanted: () => boolean): void {
  const helper = inject(UIHelper);
  const isOn = computed(isWanted);
  effect((onCleanup) => {
    if (isOn()) {
      const holder = {};
      helper.deviceKeepAwake(holder);
      onCleanup(() => helper.deviceAllowSleepAgain(holder));
    }
  });
}
