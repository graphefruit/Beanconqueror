import { TestBed } from '@angular/core/testing';

import { BrewEditComponent } from '../brew-edit.component';
import { brewEditStubs } from './brew-edit-stubs';

/**
 * The form fills itself in after it is shown and only then takes its starting
 * point; until then it is marked busy, for a screen reader and for tests.
 */
describe('BrewEditComponent while the form fills itself in', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: brewEditStubs() });
  });

  it('is busy until the form has filled itself in', () => {
    const component = TestBed.runInInjectionContext(
      () => new BrewEditComponent(),
    );

    expect(component.filling()).toBeTrue();

    component.brewLoaded();

    expect(component.filling()).toBeFalse();
  });
});
