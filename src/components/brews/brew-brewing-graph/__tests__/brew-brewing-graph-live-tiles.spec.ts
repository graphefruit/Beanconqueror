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
