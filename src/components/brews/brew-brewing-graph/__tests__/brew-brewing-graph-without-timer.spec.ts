import { config, NEVER } from 'rxjs';

import {
  linkScale,
  SayingScale,
} from '../../../../brew-session/__tests__/linked-scale';
import { Brew } from '../../../../classes/brew/brew';
import { SCALE_TIMER_COMMAND } from '../../../../classes/devices';
import { Preparation } from '../../../../classes/preparation/preparation';
import { Settings } from '../../../../classes/settings/settings';
import { PREPARATION_STYLE_TYPE } from '../../../../enums/preparations/preparationStyleTypes';
import { BrewBrewingComponent } from '../../brew-brewing/brew-brewing.component';
import { FlowSeriesBuffer } from '../../graph/flow-series-buffer';
import { BrewBrewingGraphComponent } from '../brew-brewing-graph.component';
import { linkMachineOf } from './machine-of-form';
import { recorderWith } from './recorder-with';
import { sourcesWith } from './sources-with';

describe('BrewBrewingGraphComponent before the form has its timer', () => {
  let component: BrewBrewingGraphComponent;
  let scale: SayingScale;
  let unhandledErrors: unknown[];
  let previousErrorHandler: typeof config.onUnhandledError;

  beforeEach(() => {
    // A throwing scale event handler would otherwise only surface later.
    unhandledErrors = [];
    previousErrorHandler = config.onUnhandledError;
    config.onUnhandledError = (error) => unhandledErrors.push(error);

    scale = new SayingScale();
    component = Object.assign(
      Object.create(BrewBrewingGraphComponent.prototype),
      {
        data: new Brew(),
        // The timer is there only once the view of the form is built.
        brewComponent: Object.assign(
          Object.create(BrewBrewingComponent.prototype),
          { timer: undefined },
        ),
        bleManager: { attachOnEvent: () => NEVER },
        scaleLink: linkScale(scale).link,
        platform: { is: () => false },
        uiSettingsStorage: { getSettings: () => new Settings() },
        canvaContainer: { nativeElement: document.createElement('div') },
        ...recorderWith(),
        ...sourcesWith(() => ({ scale: true })),
        uiAlert: { showConfirm: () => Promise.resolve('YES') },
        changeDetectorRef: { markForCheck: () => undefined },
      },
    );
    spyOn(component.data, 'getPreparation').and.returnValue(
      Object.assign(new Preparation(), {
        style_type: PREPARATION_STYLE_TYPE.ESPRESSO,
      }),
    );
    linkMachineOf(component);
    component.ngOnInit();
  });

  afterEach(() => {
    component.scaleLink.dispose();
    config.onUnhandledError = previousErrorHandler;
  });

  it('ignores the timer buttons of the scale', async () => {
    scale.pressButton(SCALE_TIMER_COMMAND.START);
    scale.pressButton(SCALE_TIMER_COMMAND.STOP);
    scale.pressButton(SCALE_TIMER_COMMAND.RESET);
    scale.pressButton(null);
    // RxJS reports handler errors and the reset dialog answers asynchronously.
    await new Promise((resolve) => setTimeout(resolve));

    expect(unhandledErrors).toEqual([]);
  });

  it('moves the maximized graph along without reading a timer', () => {
    const renderer = jasmine.createSpyObj('BrewChartPort', ['setViewport']);
    Object.assign(component.brewComponent, {
      maximizeFlowGraphIsShown: true,
      choosenPreparation: { style_type: PREPARATION_STYLE_TYPE.ESPRESSO },
    });
    Object.assign(component, {
      renderer: null,
      maximizedRenderer: renderer,
      liveBuffer: new FlowSeriesBuffer(),
      recording: false,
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
