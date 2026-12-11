import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import en from '../../../../../assets/i18n/en.json';
import { Water } from '../../../../../classes/water/water';
import WATER_TRACKING from '../../../../../data/tracking/waterTracking';
import { WATER_UNIT } from '../../../../../enums/water/waterUnit';
import { IWater } from '../../../../../interfaces/water/iWater';
import { UIAnalytics } from '../../../../../services/uiAnalytics';
import { freezeInDev } from '../../../../../stores/core/read-only';
import { WaterDetailComponent } from '../water-detail.component';

function entry(fields: Partial<IWater>) {
  const water = new Water();
  Object.assign(water, fields);
  return freezeInDev(JSON.parse(JSON.stringify(water)) as IWater);
}

describe('WaterDetailComponent', () => {
  let dismiss: jasmine.Spy;
  let trackEvent: jasmine.Spy;

  beforeEach(() => {
    dismiss = jasmine.createSpy('dismiss');
    trackEvent = jasmine.createSpy('trackEvent');
    TestBed.configureTestingModule({
      imports: [WaterDetailComponent],
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        { provide: ModalController, useValue: { dismiss } },
        { provide: UIAnalytics, useValue: { trackEvent } },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.use('en');
  });

  async function render(water: ReturnType<typeof entry>) {
    const fixture = TestBed.createComponent(WaterDetailComponent);
    fixture.componentRef.setInput('water', water);
    await fixture.whenStable();
    return fixture;
  }

  const values = (element: HTMLElement) =>
    [...element.querySelectorAll('.field-value')].map(
      (value) => value.textContent,
    );

  it('shows a stored water read-only under its title', async () => {
    const fixture = await render(
      entry({
        name: 'Tap water',
        note: 'Filtered\nat home',
        general_hardness: 8,
        general_hardness_type: 'DH' as WATER_UNIT,
        calcium: 40,
        calcium_type: 'MG_L' as WATER_UNIT,
        tds: 150,
        finished: true,
      }),
    );
    const element = fixture.nativeElement as HTMLElement;

    const headings = element.querySelectorAll('h1, [role="heading"]');
    expect(headings.length).toBe(1);
    expect(headings[0].textContent?.trim()).toBe('Details');
    const shown = values(element);
    expect(shown[0]).toBe('Tap water');
    expect(shown[1]).toContain('8 ');
    expect(shown[1]).not.toContain('WATER_SECTION');
    expect(shown[7]).toBe('150 ppm');
    expect(element.querySelector('pre')?.textContent).toBe('Filtered\nat home');
    const box = element.querySelector<HTMLIonCheckboxElement>('ion-checkbox');
    expect(box?.checked).toBeTrue();
    expect(box?.disabled).toBeTrue();
  });

  it('follows a new water', async () => {
    const fixture = await render(entry({ name: 'Tap water' }));

    fixture.componentRef.setInput('water', entry({ name: 'Bottled water' }));
    await fixture.whenStable();

    expect(values(fixture.nativeElement as HTMLElement)[0]).toBe(
      'Bottled water',
    );
  });

  it('tracks the opening and closes as its own dialog', async () => {
    const fixture = await render(entry({ name: 'Tap water' }));

    fixture.componentInstance.ionViewWillEnter();
    fixture.componentInstance.dismiss();

    expect(trackEvent).toHaveBeenCalledOnceWith(
      WATER_TRACKING.TITLE,
      WATER_TRACKING.ACTIONS.DETAIL,
    );
    expect(dismiss).toHaveBeenCalledOnceWith(
      { dismissed: true },
      undefined,
      WaterDetailComponent.COMPONENT_ID,
    );
  });
});
