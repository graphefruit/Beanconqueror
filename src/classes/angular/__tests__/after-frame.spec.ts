import { DestroyRef } from '@angular/core';

import { afterFrame } from '../after-frame';

/** A DestroyRef that is destroyed by hand. */
function destroyable(): { ref: DestroyRef; destroy: () => void } {
  const callbacks = new Set<() => void>();
  const ref = {
    destroyed: false,
    onDestroy: (callback: () => void) => {
      callbacks.add(callback);
      return () => callbacks.delete(callback);
    },
  } as unknown as DestroyRef;
  return { ref, destroy: () => callbacks.forEach((callback) => callback()) };
}

function frameAndTask(): Promise<void> {
  return new Promise((resolve) =>
    requestAnimationFrame(() => setTimeout(() => setTimeout(resolve))),
  );
}

describe('afterFrame', () => {
  it('runs in a task after the next frame, not before it', async () => {
    const steps: string[] = [];
    afterFrame(() => steps.push('then'));
    requestAnimationFrame(() => steps.push('frame'));
    expect(steps).toEqual([]);

    await frameAndTask();

    expect(steps).toEqual(['frame', 'then']);
  });

  it('runs nothing once destroyed before the frame', async () => {
    const { ref, destroy } = destroyable();
    const then = jasmine.createSpy('then');
    afterFrame(then, ref);
    destroy();

    await frameAndTask();

    expect(then).not.toHaveBeenCalled();
  });

  it('runs nothing once destroyed between the frame and the task', async () => {
    const { ref, destroy } = destroyable();
    const then = jasmine.createSpy('then');
    afterFrame(then, ref);
    await new Promise((resolve) => requestAnimationFrame(resolve));
    destroy();

    await frameAndTask();

    expect(then).not.toHaveBeenCalled();
  });
});
