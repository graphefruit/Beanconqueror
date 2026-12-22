import { BrewFlow } from '../../../../classes/brew/brewFlow';
import { BrewBrewingComponent } from '../brew-brewing.component';

describe('BrewBrewingComponent small helpers', () => {
  let component: BrewBrewingComponent;
  let openExternalWebpage: jasmine.Spy;
  let exportBrewFlowProfile: jasmine.Spy;

  beforeEach(() => {
    openExternalWebpage = jasmine.createSpy('openExternalWebpage');
    exportBrewFlowProfile = jasmine
      .createSpy('exportBrewFlowProfile')
      .and.resolveTo();
    component = Object.assign(Object.create(BrewBrewingComponent.prototype), {
      uiHelper: { openExternalWebpage },
      uiExcel: { exportBrewFlowProfile },
    }) as BrewBrewingComponent;
  });

  it('opens a link only when there is one', () => {
    component.openURL('');
    component.openURL('https://example.org');

    expect(openExternalWebpage).toHaveBeenCalledOnceWith('https://example.org');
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
