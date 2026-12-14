import { BrewBrewingComponent } from '../brew-brewing.component';

/** The pin of the rating and the link of the pressure profile in the form. */
describe('BrewBrewingComponent rating pin and profile link', () => {
  let component: BrewBrewingComponent;
  let openExternalWebpage: jasmine.Spy;

  beforeEach(() => {
    openExternalWebpage = jasmine.createSpy('openExternalWebpage');
    component = Object.assign(Object.create(BrewBrewingComponent.prototype), {
      uiHelper: { openExternalWebpage },
    }) as BrewBrewingComponent;
  });

  it('shows the rating on the pin with at most two decimals', () => {
    expect(component.pinFormatter(3)).toBe('3');
    expect(component.pinFormatter(2.456)).toBe('2.46');
  });

  it('shows 0 on the pin while the rating is no number', () => {
    expect(component.pinFormatter(undefined)).toBe('0');
    expect(component.pinFormatter('')).toBe('0');
  });

  it('opens the link of the pressure profile', () => {
    component.openURL('https://example.com/profile');
    expect(openExternalWebpage).toHaveBeenCalledOnceWith(
      'https://example.com/profile',
    );
  });

  it('opens nothing without a link', () => {
    component.openURL('');
    expect(openExternalWebpage).not.toHaveBeenCalled();
  });
});
