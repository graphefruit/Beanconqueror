import { Brew } from '../../../../classes/brew/brew';
import { Settings } from '../../../../classes/settings/settings';
import { BrewBrewingGraphComponent } from '../brew-brewing-graph.component';

/** The default target weight of the webhook fills the weight of a new brew. */
describe('BrewBrewingGraphComponent prefill of the webhook', () => {
  let component: BrewBrewingGraphComponent;
  let settings: Settings;
  let data: Brew;

  beforeEach(() => {
    settings = new Settings();
    Object.assign(settings.brew_by_weight_webhook, {
      active: true,
      url: 'http://192.168.1.50/relay/0?turn=off',
      defaultTargetWeight: 36,
    });
    data = new Brew();
    component = Object.assign(
      Object.create(BrewBrewingGraphComponent.prototype),
      {
        data,
        baristamode: false,
        uiSettingsStorage: { getSettings: () => settings },
        canvaContainer: { nativeElement: document.createElement('div') },
      },
    );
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
});
