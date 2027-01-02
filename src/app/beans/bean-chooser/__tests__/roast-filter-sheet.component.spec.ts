import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController, ModalOptions, Platform } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import german from '../../../../assets/i18n/de.json';
import { VALUE_PICKER_PORT } from '../../../../services/ports/value-picker-port';
import type { RoastRange } from '../../../../stores/beans/bean-filter-sheet-rules';
import { AppClock } from '../../../../stores/core/app-clock';
import { tap } from '../../../../test-utils/tap';
import {
  chooseRoast,
  RoastFilterSheetComponent,
} from '../roast-filter-sheet.component';

const WHOLE: RoastRange = { lower: 0, upper: 5, from: '', to: '' };
const LIGHT: RoastRange = {
  lower: 1.5,
  upper: 3,
  from: '2026-11-01T12:00:00.000Z',
  to: '',
};

describe('RoastFilterSheetComponent', () => {
  let fixture: ComponentFixture<RoastFilterSheetComponent>;
  let answers: unknown[];

  const element = () => fixture.nativeElement as HTMLElement;
  const shown = () => element().textContent.replace(/\s+/g, ' ');

  beforeEach(async () => {
    answers = [];
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: ModalController, useValue: {} },
        { provide: Platform, useValue: { is: () => false } },
        { provide: VALUE_PICKER_PORT, useValue: {} },
        {
          provide: AppClock,
          useValue: {
            now: signal(Date.UTC(2026, 11, 24, 12)),
            take: () => Date.UTC(2026, 11, 24, 12),
          },
        },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', german);
    translate.use('de');
    fixture = TestBed.createComponent(RoastFilterSheetComponent);
    fixture.componentRef.setInput('roast', LIGHT);
    fixture.componentRef.setInput('whole', WHOLE);
    const modal = Object.assign(document.createElement('ion-modal'), {
      dismiss: (answer: unknown) => {
        answers.push(answer);
        return Promise.resolve(true);
      },
    });
    modal.append(element());
    document.body.append(modal);
    await fixture.whenStable();
  });

  afterEach(() => element().closest('ion-modal').remove());

  it('shows what is chosen', () => {
    expect(element().querySelector('.chosen').textContent).toBe('1,5–3');
    expect(shown()).toContain('Röstdatum von');
    expect(shown()).toContain('01.11.2026');
  });

  it('shows the degree of a knob while it is dragged', async () => {
    const slider = element().querySelector('ion-range');
    slider.dispatchEvent(
      new CustomEvent('ionInput', {
        detail: { value: { lower: 1, upper: 3 } },
      }),
    );
    await fixture.whenStable();

    expect(shown()).toContain('1–3');
    expect(slider.pin).toBeFalsy();
  });

  it('answers with another degree and another day', async () => {
    element()
      .querySelector('ion-range')
      .dispatchEvent(
        new CustomEvent('ionChange', {
          detail: { value: { lower: 2, upper: 4.5 } },
        }),
      );
    await fixture.whenStable();
    expect(shown()).toContain('2–4,5');
    // Of the two days only the last one has none yet.
    tap(element(), 'Heute');
    await fixture.whenStable();
    tap(element(), 'Fertig');

    expect(answers).toEqual([
      {
        lower: 2,
        upper: 4.5,
        from: LIGHT.from,
        to: jasmine.stringMatching(/^2026-12-24T/),
      },
    ]);
  });

  it('is set back to every roast there is', async () => {
    tap(element(), 'Zurücksetzen');
    await fixture.whenStable();
    expect(shown()).toContain('0–5');
    expect(answers).toEqual([]);

    tap(element(), 'Fertig');
    expect(answers).toEqual([WHOLE]);
  });

  it('answers with nothing by its ✕', () => {
    tap(element(), 'Schließen');

    expect(answers).toEqual([undefined]);
  });

  it('opens over the sheet of a brew and hands its answer over', async () => {
    let opened: ModalOptions | undefined;
    const modals = {
      create: (options: ModalOptions) => {
        opened = options;
        const modal = document.createElement('div');
        return Promise.resolve(
          Object.assign(modal, {
            present: () => Promise.resolve(),
            onWillDismiss: () => Promise.resolve({ data: LIGHT }),
          }),
        );
      },
    } as unknown as ModalController;

    const given = { roast: WHOLE, whole: WHOLE, format: 'DD.MM.YYYY' };

    expect(await chooseRoast(modals, false, given)).toEqual(LIGHT);
    expect(opened.component).toBe(RoastFilterSheetComponent);
    expect(opened.componentProps).toEqual(given);
    expect(opened.cssClass).toContain('bq-sheet');
  });
});
