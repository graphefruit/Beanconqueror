import { signal } from '@angular/core';

import { NEVER } from 'rxjs';

import { linkScale } from '../../../../brew-session/__tests__/linked-scale';
import { Brew } from '../../../../classes/brew/brew';
import { Preparation } from '../../../../classes/preparation/preparation';
import { PreparationDeviceType } from '../../../../classes/preparationDevice';
import { Settings } from '../../../../classes/settings/settings';
import { BrewBrewingGraphComponent } from '../brew-brewing-graph.component';
import { formOf } from './form-of';
import { linkMachineOf } from './machine-of-form';
import { recorderWith } from './recorder-with';

/** The default target weight of the webhook fills the weight of a new brew. */
describe('BrewBrewingGraphComponent prefill of the webhook', () => {
  let component: BrewBrewingGraphComponent;
  let settings: Settings;
  let data: Brew;
  let preparation: Preparation;

  beforeEach(() => {
    settings = new Settings();
    Object.assign(settings.brew_by_weight_webhook, {
      active: true,
      url: 'http://192.168.1.50/relay/0?turn=off',
      defaultTargetWeight: 36,
    });
    data = new Brew();
    preparation = new Preparation();
    spyOn(data, 'getPreparation').and.returnValue(preparation);
    component = Object.assign(
      Object.create(BrewBrewingGraphComponent.prototype),
      {
        data,
        baristamode: false,
        isEdit: false,
        uiSettingsStorage: { getSettings: () => settings },
        canvaContainer: { nativeElement: document.createElement('div') },
        preparationStyle: signal(undefined),
        ...recorderWith(),
        scaleLink: linkScale(null).link,
        bleManager: { attachOnEvent: () => NEVER },
        // As the template of the form binds it.
        webhookTarget: {
          emit: (grams: number) =>
            formOf(data, { isEdit: component.isEdit })['prefillWebhookTarget'](
              grams,
            ),
        },
      },
    );
    linkMachineOf(component);
  });

  afterEach(() => component['graphSizes']?.disconnect());

  it('fills the weight of a new brew', () => {
    component.ngOnInit();

    expect(data.brew_beverage_quantity).toBe(36);
  });

  it('leaves the barista mode alone', () => {
    component.baristamode = true;

    component.ngOnInit();

    expect(data.brew_beverage_quantity).toBe(0);
  });

  it('keeps the weight a repeated brew already brought along', () => {
    data.brew_beverage_quantity = 38.5;

    component.ngOnInit();

    expect(data.brew_beverage_quantity).toBe(38.5);
  });

  it('leaves the weight of an edited brew as it was, also none', () => {
    component.isEdit = true;

    component.ngOnInit();

    expect(data.brew_beverage_quantity).toBe(0);
  });

  for (const type of [
    PreparationDeviceType.GAGGIMATE,
    PreparationDeviceType.GAGGIUINO,
  ]) {
    it(`fills the weight for a ${type}, whose shot only the webhook stops`, () => {
      preparation.connectedPreparationDevice.type = type;

      component.ngOnInit();

      expect(data.brew_beverage_quantity).toBe(36);
    });
  }

  it('leaves a brew of a method whose machine the app stops alone', () => {
    preparation.connectedPreparationDevice.type =
      PreparationDeviceType.SANREMO_YOU;

    component.ngOnInit();

    expect(data.brew_beverage_quantity).toBe(0);
  });
});
