import { BrewFlow } from '../../../../classes/brew/brewFlow';
import { BrewBrewingComponent } from '../brew-brewing.component';

describe('BrewBrewingComponent small helpers', () => {
  let component: BrewBrewingComponent;
  let uiHelper: Record<
    'openExternalWebpage' | 'toFixedIfNecessary',
    jasmine.Spy
  >;
  let scale: { getWeight(): number } | null;
  let exportBrewFlowProfile: jasmine.Spy;

  beforeEach(() => {
    uiHelper = jasmine.createSpyObj('UIHelper', [
      'openExternalWebpage',
      'toFixedIfNecessary',
    ]);
    uiHelper.toFixedIfNecessary.and.callFake(
      (value: number, digits: number) => +value.toFixed(digits),
    );
    scale = null;
    exportBrewFlowProfile = jasmine
      .createSpy('exportBrewFlowProfile')
      .and.resolveTo();
    component = Object.assign(Object.create(BrewBrewingComponent.prototype), {
      uiHelper,
      bleManager: { getScale: () => scale },
      uiExcel: { exportBrewFlowProfile },
    }) as BrewBrewingComponent;
  });

  it('opens a link only when there is one', () => {
    component.openURL('');
    component.openURL('https://example.org');

    expect(uiHelper.openExternalWebpage).toHaveBeenCalledOnceWith(
      'https://example.org',
    );
  });

  it('shows a slider value with at most two decimals, and 0 for no number', () => {
    expect(component.pinFormatter('9.126')).toBe('9.13');
    expect(component.pinFormatter(18)).toBe('18');
    expect(component.pinFormatter('abc')).toBe('0');
  });

  it('reads the weight of the scale with one decimal, and 0 without a scale', () => {
    expect(component.getActualScaleWeight()).toBe(0);

    scale = { getWeight: () => 36.46 };

    expect(component.getActualScaleWeight()).toBe(36.5);
  });

  it('exports the recorded graph', async () => {
    const flow = new BrewFlow();
    component.brewBrewingGraphEl = {
      flow_profile_raw: flow,
    } as BrewBrewingComponent['brewBrewingGraphEl'];

    await component.downloadFlowProfile();

    expect(exportBrewFlowProfile).toHaveBeenCalledOnceWith(flow);
  });
});
