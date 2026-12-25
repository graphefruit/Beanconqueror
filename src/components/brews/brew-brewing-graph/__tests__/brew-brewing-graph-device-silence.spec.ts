import { RecordedScale } from '../../../../brew-session/__tests__/recorded-devices';
import { SessionByHand } from '../../../../brew-session/__tests__/session-by-hand';
import { DEVICE_SILENCE_MS } from '../../../../brew-session/rules/deviceSilenceHint';
import { advance, useFakeClock } from '../../../../test-utils/fake-clock';
import { graphOn } from './graph-on';

/** When a scale counts as silent is in the specs of ReadingPath, that of a sensor in those of SensorLinks. */
describe('BrewBrewingGraphComponent hint on a silent scale', () => {
  useFakeClock();

  it('says it as the form shows it, and notes the name of the scale for the log', async () => {
    const announce = jasmine.createSpy('announce');
    const warn = jasmine.createSpy('warn');
    const hand = new SessionByHand();
    hand.connect(new RecordedScale('LUNAR-123'));
    graphOn(hand, {
      platform: { platforms: () => ['android'] },
      translate: { instant: (_key: string) => `text of ${_key}` },
      announcer: { announce },
      uiLog: { warn },
    });
    hand.run.parts.readingPath.showScale();
    await advance(DEVICE_SILENCE_MS);

    expect(announce).toHaveBeenCalledOnceWith(
      'text of DEVICE_SILENCE_HINT.SCALE',
      'polite',
      'device-silence-scale',
    );
    expect(warn.calls.mostRecent().args[0]).toContain('LUNAR-123');
    hand.run.dispose();
  });
});
