import { Subject } from 'rxjs';

import { RecordedScale } from '../../../../brew-session/__tests__/recorded-devices';
import { SessionByHand } from '../../../../brew-session/__tests__/session-by-hand';
import type { SilentDevice } from '../../../../brew-session/rules/deviceSilenceHint';
import { graphOn } from './graph-on';

describe('BrewBrewingGraphComponent beside a scale that is back silent', () => {
  let hand: SessionByHand;

  afterEach(() => hand.run.dispose());

  it('forgets the weight that it has shown with the silence of that alone', async () => {
    hand = new SessionByHand({ settings: { bluetooth_command_delay: 0 } });
    const tile = document.createElement('div');
    graphOn(hand, {
      smartScaleWeightEl: { nativeElement: tile },
      weightForgotten: new Subject(),
      brewComponent: { rearmFirstDrip: () => undefined },
      showRecording: () => undefined,
    });
    hand.connect(new RecordedScale());
    await hand.run.start('button');
    hand.connect(null);
    hand.connect(new RecordedScale());
    tile.textContent = '14.5 g';
    const isSilent = (device: SilentDevice) =>
      hand.run.progress.tell({ kind: 'silent', device, name: '', hint: '' });

    isSilent('pressure');
    expect(tile.textContent).toBe('14.5 g');
    isSilent('scale');
    expect(tile.textContent).toBe('? g');
  });
});
