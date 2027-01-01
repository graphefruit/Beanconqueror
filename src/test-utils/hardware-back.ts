import { TestBed } from '@angular/core/testing';

import { Platform } from '@ionic/angular';

type Handler = (processNextHandler: () => void) => unknown;

/**
 * The back button of Android with the handlers it has at the moment. To be
 * called before the component is created.
 */
export function hardwareBack(): {
  /** Presses it: whether the handler of the component took it. */
  press: () => 'taken' | 'passed on';
} {
  const handlers = new Set<Handler>();
  const { backButton } = TestBed.inject(Platform);
  spyOn(backButton, 'subscribeWithPriority').and.callFake(((
    _priority: number,
    handler: Handler,
  ) => {
    handlers.add(handler);
    return { unsubscribe: () => handlers.delete(handler) };
  }) as unknown as typeof backButton.subscribeWithPriority);
  return {
    press: () => {
      const handler = [...handlers].at(-1);
      let isPassedOn = !handler;
      handler?.(() => (isPassedOn = true));
      return isPassedOn ? 'passed on' : 'taken';
    },
  };
}
