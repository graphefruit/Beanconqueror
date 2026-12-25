import { NEVER } from 'rxjs';

import { SessionByHand } from '../../../../brew-session/__tests__/session-by-hand';
import { modeOfFormerForm } from '../../../../brew-session/former-form';
import { Brew } from '../../../../classes/brew/brew';
import { Preparation } from '../../../../classes/preparation/preparation';
import { PreparationDeviceType } from '../../../../classes/preparationDevice';
import { Settings } from '../../../../classes/settings/settings';
import type { BrewBrewingGraphComponent } from '../brew-brewing-graph.component';
import { formOf } from './form-of';
import { graphOn } from './graph-on';

/** The default target weight of the webhook fills the weight of a new brew. */
describe('BrewBrewingGraphComponent prefill of the webhook', () => {
  let hand: SessionByHand;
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
    open();
  });

  afterEach(() => {
    component['graphSizes']?.disconnect();
    hand.run.dispose();
  });

  /** The graph on such a page. */
  function open(page: { barista?: boolean; edits?: boolean } = {}): void {
    const { barista = false, edits = false } = page;
    hand?.run.dispose();
    hand = new SessionByHand({
      mode: modeOfFormerForm({ barista, edits }),
      settings,
    });
    component = graphOn(hand, {
      data,
      baristamode: barista,
      isEdit: edits,
      uiSettingsStorage: { getSettings: () => settings },
      canvaContainer: { nativeElement: document.createElement('div') },
      bleManager: { attachOnEvent: () => NEVER },
      // As the template of the form binds it.
      webhookTarget: {
        emit: (grams: number) =>
          formOf(data, { isEdit: edits })['prefillWebhookTarget'](grams),
      },
    });
  }

  it('fills the weight of a new brew', () => {
    component.ngOnInit();

    expect(data.brew_beverage_quantity).toBe(36);
  });

  it('leaves the barista mode alone', () => {
    open({ barista: true });

    component.ngOnInit();

    expect(data.brew_beverage_quantity).toBe(0);
  });

  it('keeps the weight a repeated brew already brought along', () => {
    data.brew_beverage_quantity = 38.5;
    hand.choose({ beverage: 38.5 });

    component.ngOnInit();

    expect(data.brew_beverage_quantity).toBe(38.5);
  });

  it('keeps what was weighed before the form was done with its machine', () => {
    component.ngOnInit();
    data.brew_beverage_quantity = 12.4;

    component.webhookTarget.emit(hand.run.parts.weightStops.webhookAsSet());

    expect(data.brew_beverage_quantity).toBe(12.4);
  });

  it('leaves the weight of an edited brew as it was, also none', () => {
    open({ edits: true });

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
