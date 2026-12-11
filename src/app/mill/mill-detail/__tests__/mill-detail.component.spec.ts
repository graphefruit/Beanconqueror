import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import en from '../../../../assets/i18n/en.json';
import { Mill } from '../../../../classes/mill/mill';
import MILL_TRACKING from '../../../../data/tracking/millTracking';
import { IMill } from '../../../../interfaces/mill/iMill';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { freezeInDev } from '../../../../stores/core/read-only';
import { MillDetailComponent } from '../mill-detail.component';

function entry(fields: Partial<IMill>) {
  const mill = new Mill();
  Object.assign(mill, fields);
  return freezeInDev(JSON.parse(JSON.stringify(mill)) as IMill);
}

describe('MillDetailComponent', () => {
  let dismiss: jasmine.Spy;
  let trackEvent: jasmine.Spy;

  beforeEach(() => {
    dismiss = jasmine.createSpy('dismiss');
    trackEvent = jasmine.createSpy('trackEvent');
    TestBed.configureTestingModule({
      imports: [MillDetailComponent],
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

  async function render(mill: ReturnType<typeof entry>) {
    const fixture = TestBed.createComponent(MillDetailComponent);
    fixture.componentRef.setInput('mill', mill);
    await fixture.whenStable();
    return fixture;
  }

  it('shows a stored grinder read-only under its title', async () => {
    const fixture = await render(
      entry({
        name: 'Electric grinder',
        note: 'Burrs changed\nin spring',
        has_adjustable_speed: true,
        has_timer: false,
      }),
    );
    const element = fixture.nativeElement as HTMLElement;

    const headings = element.querySelectorAll('h1, [role="heading"]');
    expect(headings.length).toBe(1);
    expect(headings[0].textContent?.trim()).toBe('Grinder details');
    expect(element.querySelector('.field-value')?.textContent).toBe(
      'Electric grinder',
    );
    expect(element.querySelector('pre')?.textContent).toBe(
      'Burrs changed\nin spring',
    );
    const boxes = [
      ...element.querySelectorAll<HTMLIonCheckboxElement>('ion-checkbox'),
    ];
    expect(boxes.map((box) => box.checked)).toEqual([true, false]);
    expect(boxes.every((box) => box.disabled)).toBeTrue();
  });

  it('follows a new grinder', async () => {
    const fixture = await render(entry({ name: 'Hand grinder' }));

    fixture.componentRef.setInput('mill', entry({ name: 'Other grinder' }));
    await fixture.whenStable();

    expect(
      (fixture.nativeElement as HTMLElement).querySelector('.field-value')
        ?.textContent,
    ).toBe('Other grinder');
  });

  it('tracks the opening and closes as its own dialog', async () => {
    const fixture = await render(entry({ name: 'Hand grinder' }));

    fixture.componentInstance.ionViewWillEnter();
    fixture.componentInstance.dismiss();

    expect(trackEvent).toHaveBeenCalledOnceWith(
      MILL_TRACKING.TITLE,
      MILL_TRACKING.ACTIONS.DETAIL,
    );
    expect(dismiss).toHaveBeenCalledOnceWith(
      { dismissed: true },
      undefined,
      MillDetailComponent.COMPONENT_ID,
    );
  });
});
