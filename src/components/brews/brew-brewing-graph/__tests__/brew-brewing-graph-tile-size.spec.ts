import { RecordedScale } from '../../../../brew-session/__tests__/recorded-devices';
import { SessionByHand } from '../../../../brew-session/__tests__/session-by-hand';
import { Brew } from '../../../../classes/brew/brew';
import { BrewFlow } from '../../../../classes/brew/brewFlow';
import { graphOn } from './graph-on';

/**
 * The graph only shows when there is something to draw. The width of the
 * live tiles is a pure rule with its own tests (`liveTileColumns`).
 */
describe('BrewBrewingGraphComponent graph visibility', () => {
  describe('graph without a device', () => {
    const hiddenFor = (
      _isEdit: boolean,
      _flowProfile: string,
      _raw: BrewFlow,
      hand = new SessionByHand(),
    ): boolean => {
      const data = new Brew();
      data.flow_profile = _flowProfile;
      hand.run.parts.recorder.load(_raw);
      return graphOn(hand, {
        data,
        isEdit: _isEdit,
      }).shallFlowProfileBeHidden();
    };

    it('is hidden while nothing was recorded', () => {
      expect(hiddenFor(false, '', new BrewFlow())).toBeTrue();
    });

    it('shows from the start with a connected scale, so that no button of the header is swapped later', () => {
      const hand = new SessionByHand();
      hand.connect(new RecordedScale());
      expect(hiddenFor(false, '', new BrewFlow(), hand)).toBeFalse();
    });

    it('shows in a browser, which has no Bluetooth and so counts every device as there', () => {
      const hand = new SessionByHand({ hasBluetooth: false });
      expect(hiddenFor(false, '', new BrewFlow(), hand)).toBeFalse();
    });

    it('shows the saved graph of an edited brew', () => {
      expect(hiddenFor(true, 'flow.json', new BrewFlow())).toBeFalse();
    });

    it('shows once values were recorded', () => {
      const raw = new BrewFlow();
      raw.temperatureFlow.push({} as never);
      expect(hiddenFor(false, '', raw)).toBeFalse();
    });

    it('shows a graph also when its file lacks a series', () => {
      const { temperatureFlow } = new BrewFlow();
      temperatureFlow.push({} as never);
      expect(hiddenFor(false, '', { temperatureFlow } as BrewFlow)).toBeFalse();
    });
  });
});
