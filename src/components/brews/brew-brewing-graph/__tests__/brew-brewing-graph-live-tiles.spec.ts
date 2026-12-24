import { Subject } from 'rxjs';

import type { LiveReading } from '../../../../stores/brews/live-view-rules';
import { BrewBrewingGraphComponent } from '../brew-brewing-graph.component';
import { CoveredText } from '../covered-text';

/** The live pressure tile above the graph; a tap on it is in the specs of whole brews. */
describe('BrewBrewingGraphComponent live tiles', () => {
  let component: BrewBrewingGraphComponent;
  let tile: HTMLElement;
  let readings: Subject<LiveReading>;

  beforeEach(() => {
    tile = document.createElement('div');
    readings = new Subject();
    component = Object.assign(
      Object.create(BrewBrewingGraphComponent.prototype),
      {
        formText: new CoveredText(),
        pressureEl: { nativeElement: tile },
        shown: readings,
      },
    );
  });

  describe('pressure', () => {
    it('shows the live pressure with its unit bar', () => {
      component.setActualPressureInformation(0);

      expect(tile.textContent).toBe('0 bar');
    });

    it('hands the live pressure on to the live view', () => {
      const shown: LiveReading[] = [];
      readings.subscribe((reading) => shown.push(reading));

      component.setActualPressureInformation(8.5);
      component.setActualPressureInformation(9);

      expect(shown).toEqual([{ pressure: 8.5 }, { pressure: 9 }]);
    });
  });
});
