import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { TranslateService } from '@ngx-translate/core';

import BREW_TRACKING from '../../../../data/tracking/brewTracking';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { BrewBrixCalculatorComponent } from '../brew-brix-calculator.component';

/**
 * A refractometer for sugar shows Brix; the calculator turns it into the TDS
 * of coffee: (0.0036 · Brix + 0.7897) · Brix − 0.0071.
 */
describe('Brix calculator', () => {
  let component: BrewBrixCalculatorComponent;
  let dismiss: jasmine.Spy;
  let trackEvent: jasmine.Spy;

  beforeEach(() => {
    dismiss = jasmine.createSpy('dismiss');
    trackEvent = jasmine.createSpy('trackEvent');
    TestBed.configureTestingModule({
      providers: [
        { provide: ModalController, useValue: { dismiss } },
        { provide: UIAnalytics, useValue: { trackEvent } },
        { provide: TranslateService, useValue: { getCurrentLang: () => 'de' } },
      ],
    });
    component = TestBed.runInInjectionContext(
      () => new BrewBrixCalculatorComponent(),
    );
  });

  it('counts each opening as a Brix calculation of a brew', () => {
    component.ionViewWillEnter();

    expect(trackEvent).toHaveBeenCalledOnceWith(
      BREW_TRACKING.TITLE,
      BREW_TRACKING.ACTIONS.BRIX_CALCULATION,
    );
  });

  async function tdsFor(brix: number | string): Promise<number> {
    component.brix = brix;
    await component.setBrix();
    return (dismiss.calls.mostRecent().args[0] as { tds: number }).tds;
  }

  it('turns Brix into the TDS of coffee, rounded to two decimals', async () => {
    expect(await tdsFor(1.8)).toBe(1.43);
    expect(await tdsFor(10)).toBe(8.25);
    expect(await tdsFor(12.5)).toBe(10.43);
  });

  it('gives a TDS of 0 for a Brix of 0, never a negative one', async () => {
    expect(await tdsFor(0)).toBe(0);
    expect(await tdsFor(0.005)).toBe(0);
  });

  it('reads a Brix typed with a decimal comma or as text', async () => {
    expect(await tdsFor('8,5')).toBe(6.97);
    expect(await tdsFor('1.8')).toBe(1.43);
  });

  it('reads the grouping of the app language', async () => {
    // 1.234 Brix in German is 1234; one with a decimal comma stays 1.234.
    expect(await tdsFor('1,234')).toBe(await tdsFor(1.234));
    expect(await tdsFor('1.234')).toBe(await tdsFor(1234));
  });

  it('hands no TDS back for a Brix it cannot read', async () => {
    component.brix = 'abc';
    await component.setBrix();

    expect(dismiss.calls.mostRecent().args[0]).toEqual({ dismissed: true });
  });

  it('hands the TDS to the brew form', async () => {
    await tdsFor(1.8);

    expect(dismiss).toHaveBeenCalledWith(
      { tds: 1.43, dismissed: true },
      undefined,
      BrewBrixCalculatorComponent.COMPONENT_ID,
    );
  });

  it('hands no TDS back when closed without taking it', () => {
    component.dismiss();

    expect(dismiss.calls.mostRecent().args[0]).toEqual({ dismissed: true });
  });
});
