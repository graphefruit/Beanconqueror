import { signal } from '@angular/core';

import { SayingScale } from '../../../../brew-session/__tests__/linked-scale';
import { SessionByHand } from '../../../../brew-session/__tests__/session-by-hand';
import { BREW_FORM, STORED_BREW } from '../../../../brew-session/brew-modes';
import type { DeviceChange } from '../../../../brew-session/brew-parts';
import { useRunningClock } from '../../../../test-utils/fake-clock';
import { BrewBrewingComponent } from '../brew-brewing.component';

/** What is thrown away is in the specs of the session. */
describe('The graph of the brew form', () => {
  useRunningClock();

  let hand: SessionByHand;
  let happened: string[];

  afterEach(() => hand.run.dispose());

  /** The form of a stored brew, or of a new one, as its session tells it what is left to it. */
  function open(isEdit: boolean): void {
    happened = [];
    hand = new SessionByHand({ mode: isEdit ? STORED_BREW : BREW_FORM });
    const graph = {
      readReference: () => {
        happened.push('reads the graph to compare with');
        return Promise.resolve();
      },
      redrawGraph: () => happened.push('is drawn anew'),
      redrawUnlessRuns: () => happened.push('follows a device'),
    };
    const form = Object.assign(
      Object.create(BrewBrewingComponent.prototype) as object,
      {
        isEdit,
        graph: signal(graph),
        takeMeasured: () => happened.push('takes what was measured'),
        checkChanges: () => undefined,
      },
    ) as unknown as {
      showAnew(): Promise<void>;
      followDevice(change: DeviceChange): void;
    };
    hand.run.follow({
      deviceFollowed: (change) => form.followDevice(change),
      isSetBack: () => form.showAnew(),
    });
    hand.connect(new SayingScale());
  }

  it('is drawn anew once the brew was thrown away, for a stored one with the graph to compare with', async () => {
    open(true);
    await hand.run.reset();
    expect(happened).toEqual([
      'reads the graph to compare with',
      'is drawn anew',
    ]);
  });

  it('keeps the graph to compare with of a new brew, which is stored nowhere yet', async () => {
    open(false);
    await hand.run.reset();
    expect(happened).toEqual(['is drawn anew']);
  });

  it('follows a device that comes, and one that goes leaves it as it is', () => {
    open(false);
    hand.deviceChanges$.next({ device: 'scale', came: false });
    expect(happened).toEqual(['takes what was measured']);
    hand.deviceChanges$.next({ device: 'pressure', came: true });
    expect(happened.at(-1)).toBe('follows a device');
  });
});
