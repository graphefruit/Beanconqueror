import { signal } from '@angular/core';

import { Brew } from '../../../../classes/brew/brew';
import { BrewFlow } from '../../../../classes/brew/brewFlow';
import { Preparation } from '../../../../classes/preparation/preparation';
import { Settings } from '../../../../classes/settings/settings';
import { PREPARATION_STYLE_TYPE } from '../../../../enums/preparations/preparationStyleTypes';
import { UIBrewHelper } from '../../../../services/uiBrewHelper';
import { UIHelper } from '../../../../services/uiHelper';
import { FlowSeriesBuffer } from '../../graph/flow-series-buffer';
import { BrewBrewingGraphComponent } from '../brew-brewing-graph.component';

/** The first drip of an espresso, which the graph finds in the weights of the scale. */
describe('BrewBrewingGraphComponent first drip from the scale', () => {
  let component: BrewBrewingGraphComponent;
  let settings: Settings;
  let preparation: Preparation;
  let data: Brew;
  let brewComponent: {
    timer: { showDripTimer: boolean };
    choosenPreparation: Preparation;
    getTime: () => number;
    firstDripDetected: jasmine.Spy;
  };

  beforeEach(() => {
    settings = new Settings();
    settings.bluetooth_scale_first_drip_threshold = 0.5;
    settings.manage_parameters.coffee_first_drip_time = true;
    preparation = new Preparation();
    preparation.style_type = PREPARATION_STYLE_TYPE.ESPRESSO;
    data = new Brew();
    brewComponent = {
      timer: { showDripTimer: true },
      choosenPreparation: preparation,
      getTime: () => 0,
      firstDripDetected: jasmine.createSpy('firstDripDetected'),
    };

    component = Object.assign(
      Object.create(BrewBrewingGraphComponent.prototype),
      {
        data,
        settings,
        baristamode: false,
        ignoreScaleWeight: false,
        flow_profile_raw: new BrewFlow(),
        flowProfileShown: signal(false),
        liveBuffer: new FlowSeriesBuffer(),
        flowProfileArr: [],
        flowProfileArrObjs: [],
        flowProfileTempAll: [],
        flowTime: undefined,
        flowSecondTick: 0,
        flowNCalculation: 0,
        startingFlowTime: Date.now(),
        uiHelper: Object.create(UIHelper.prototype),
        uiBrewHelper: Object.create(UIBrewHelper.prototype),
        changeDetectorRef: jasmine.createSpyObj('ChangeDetectorRef', [
          'markForCheck',
        ]),
        brewComponent,
      },
    );
    Object.assign(component, { hasEspressoShotEnded: () => false });
  });

  function weigh(...weights: number[]): void {
    for (const weight of weights) {
      component['__setFlowProfile']({
        actual: weight,
        notMutatedWeight: weight,
      });
    }
  }

  it('is set when the weight reaches the threshold', () => {
    weigh(0, 0.2, 0.4);
    expect(brewComponent.firstDripDetected).not.toHaveBeenCalled();

    weigh(0.5);
    expect(brewComponent.firstDripDetected).toHaveBeenCalled();
  });

  it('is not set again once there is a first drip time', () => {
    data.coffee_first_drip_time = 4;

    weigh(0.6);

    expect(brewComponent.firstDripDetected).not.toHaveBeenCalled();
  });

  it('is set though the timer offers no first drip button, as the scale finds it', () => {
    brewComponent.timer.showDripTimer = false;

    weigh(0.6);

    expect(brewComponent.firstDripDetected).toHaveBeenCalled();
  });

  it('is not set on the barista page', () => {
    Object.assign(component, { baristamode: true });

    weigh(0.6);

    expect(brewComponent.firstDripDetected).not.toHaveBeenCalled();
  });

  it('is not set when the first drip field is turned off', () => {
    settings.manage_parameters.coffee_first_drip_time = false;

    weigh(0.6);

    expect(brewComponent.firstDripDetected).not.toHaveBeenCalled();
  });

  it('follows the first drip field of a preparation with its own parameters', () => {
    settings.manage_parameters.coffee_first_drip_time = false;
    preparation.use_custom_parameters = true;
    preparation.manage_parameters.coffee_first_drip_time = true;

    weigh(0.6);

    expect(brewComponent.firstDripDetected).toHaveBeenCalled();
  });

  it('is not set for a brew that is not an espresso', () => {
    preparation.style_type = PREPARATION_STYLE_TYPE.POUR_OVER;

    weigh(0.6);

    expect(brewComponent.firstDripDetected).not.toHaveBeenCalled();
  });
});
