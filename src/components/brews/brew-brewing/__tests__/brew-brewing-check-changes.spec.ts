import { BrewBrewingComponent } from '../brew-brewing.component';

/**
 * Scales and machines change plain fields of the brew in their callbacks and
 * then ask the form to show them.
 */
describe('BrewBrewingComponent checkChanges', () => {
  it('marks the form for the next check right away', () => {
    const markForCheck = jasmine.createSpy('markForCheck');
    const component: BrewBrewingComponent = Object.assign(
      Object.create(BrewBrewingComponent.prototype),
      {
        data: undefined,
        changeDetectorRef: { markForCheck, detectChanges: () => undefined },
      },
    );

    component.checkChanges();

    expect(markForCheck).toHaveBeenCalled();
  });
});
