import type { BrewSessionDriver } from '../../../../brew-session/__tests__/brew-session-driver';
import {
  RecordedPressure,
  RecordedScale,
} from '../../../../brew-session/__tests__/recorded-devices';
import { useBrewSession } from '../../../../brew-session/__tests__/use-brew-session';
import { BrewBrewingGraphComponent } from '../brew-brewing-graph.component';
import { CoveredText } from '../covered-text';

/** The live pressure tile above the graph; a tap on it is in the specs of whole brews. */
describe('BrewBrewingGraphComponent live tiles', () => {
  let component: BrewBrewingGraphComponent;
  let tile: HTMLElement;

  beforeEach(() => {
    tile = document.createElement('div');
    component = Object.assign(
      Object.create(BrewBrewingGraphComponent.prototype),
      {
        formText: new CoveredText(),
        pressureEl: { nativeElement: tile },
      },
    );
  });

  describe('pressure', () => {
    it('shows the live pressure with its unit bar', () => {
      component.setActualPressureInformation(0);

      expect(tile.textContent).toBe('0 bar');
    });
  });
});

/** Above the graph in the form of a whole brew. */
describe('BrewBrewingGraphComponent tile of the weight', () => {
  let driver: BrewSessionDriver;
  const { startEspresso } = useBrewSession((own) => (driver = own));

  const shown = () =>
    [...document.querySelectorAll('brew-brewing-graph ion-card-header')]
      .map(({ textContent }) => textContent.trim())
      .find((text) => text.startsWith('BREW_FLOW_WEIGHT'));

  it('has the ratio of another dose with the next reading of any device', async () => {
    // This one says no more until something is poured again.
    const scale = new RecordedScale('scale', { onlyChanges: true });
    await startEspresso({
      scale,
      pressure: new RecordedPressure(),
      settings: { bluetooth_scale_maximize_on_start_timer: false },
    });
    scale.put({ brew: 36 });
    await driver.wait(500);
    expect(shown()).toBe('BREW_FLOW_WEIGHT36 g(1 / 2.00)');

    await driver.enter('dose', '12');
    await driver.wait(200);
    expect(shown()).toBe('BREW_FLOW_WEIGHT36 g(1 / 3.00)');
  });
});
