import { SessionByHand } from '../../../../brew-session/__tests__/session-by-hand';
import { Brew } from '../../../../classes/brew/brew';
import { Preparation } from '../../../../classes/preparation/preparation';
import { Settings } from '../../../../classes/settings/settings';
import { PREPARATION_STYLE_TYPE } from '../../../../enums/preparations/preparationStyleTypes';
import { BrewBrewingComponent } from '../../brew-brewing/brew-brewing.component';
import type { BrewBrewingGraphComponent } from '../brew-brewing-graph.component';
import { graphOn } from './graph-on';

describe('BrewBrewingGraphComponent before the form has its timer', () => {
  let hand: SessionByHand;
  let component: BrewBrewingGraphComponent;

  beforeEach(() => {
    hand = new SessionByHand({ showsTime: () => false });
    component = graphOn(hand, {
      data: new Brew(),
      // The timer is there only once the view of the form is built.
      brewComponent: Object.assign(
        Object.create(BrewBrewingComponent.prototype),
        { timer: undefined },
      ),
      platform: { is: () => false },
      uiSettingsStorage: { getSettings: () => new Settings() },
      canvaContainer: { nativeElement: document.createElement('div') },
      changeDetectorRef: { markForCheck: () => undefined },
    });
    spyOn(component.data, 'getPreparation').and.returnValue(
      Object.assign(new Preparation(), {
        style_type: PREPARATION_STYLE_TYPE.ESPRESSO,
      }),
    );
    component.ngOnInit();
  });

  afterEach(() => hand.run.dispose());

  it('moves the maximized graph along without reading a timer', () => {
    const renderer = jasmine.createSpyObj('BrewChartPort', ['setViewport']);
    Object.assign(component.brewComponent, {
      maximizeFlowGraphIsShown: true,
      choosenPreparation: { style_type: PREPARATION_STYLE_TYPE.ESPRESSO },
    });
    Object.assign(component, {
      renderer: null,
      maximizedRenderer: renderer,
      brewUsage: { storedBrewsOf: () => [] },
      settings: {
        graph_time: {
          ESPRESSO: { NORMAL_SCREEN: 60, FULL_SCREEN: 90 },
          FILTER: { NORMAL_SCREEN: 300, FULL_SCREEN: 600 },
        },
      },
    });

    expect(() => component.updateChart()).not.toThrow();
    expect(renderer.setViewport).toHaveBeenCalledOnceWith({
      mode: 'grow',
      startSec: 90,
    });
  });
});
