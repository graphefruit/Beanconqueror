import { TestBed } from '@angular/core/testing';

import { Platform } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { EMPTY } from 'rxjs';

import { VALUE_PICKER_PORT } from '../../../../services/ports/value-picker-port';
import { AppClock } from '../../../../stores/core/app-clock';
import { BeanDateRowComponent } from '../bean-date-row.component';

const NOW = Date.parse('2026-03-01T18:30:00.000Z');

describe('BeanDateRowComponent', () => {
  let capacitor: boolean;
  let pickDate: jasmine.Spy;

  beforeEach(() => {
    capacitor = false;
    pickDate = jasmine.createSpy('pickDate');
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        {
          provide: Platform,
          useValue: { is: () => capacitor, pause: EMPTY, resume: EMPTY },
        },
        { provide: VALUE_PICKER_PORT, useValue: { pickDate } },
        { provide: AppClock, useValue: { take: () => NOW } },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', {
      BEAN_DATA_ROASTING_DATE: 'Roast date',
      TODAY: 'Today',
      YESTERDAY: 'Yesterday',
      BEAN_PAGE_DATE_PICK: 'Choose date',
      DATE_REMOVE: 'Remove date',
      A11Y: {
        CELL_VALUE: '{{label}}: {{value}}',
        CELL_RECOGNISED: 'recognised',
      },
    });
    translate.use('en');
  });

  async function show(value: string, recognised = false) {
    const fixture = TestBed.createComponent(BeanDateRowComponent);
    fixture.componentRef.setInput('label', 'BEAN_DATA_ROASTING_DATE');
    fixture.componentRef.setInput('value', value);
    fixture.componentRef.setInput('format', 'DD.MM.YYYY');
    fixture.componentRef.setInput('recognised', recognised);
    const chosen: string[] = [];
    fixture.componentInstance.valueChange.subscribe((date) =>
      chosen.push(date),
    );
    fixture.detectChanges();
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const buttons = () => [...element.querySelectorAll('button')];
    const set = async (name: string, value: string) => {
      fixture.componentRef.setInput(name, value);
      fixture.detectChanges();
      await fixture.whenStable();
    };
    return { element, buttons, chosen, set };
  }

  it('offers today, yesterday and a date while empty, named by the label', async () => {
    const { element, buttons, chosen } = await show('');

    const group = element.querySelector('[role="group"]');
    expect(
      document.getElementById(group?.getAttribute('aria-labelledby') ?? '')
        ?.textContent,
    ).toContain('Roast date');
    expect(
      buttons().map(
        (button) =>
          button.getAttribute('aria-label') ?? button.textContent?.trim(),
      ),
    ).toEqual(['Today', 'Yesterday', 'Choose date']);
    buttons()[0].click();
    buttons()[1].click();
    expect(chosen).toEqual([
      '2026-03-01T18:30:00.000Z',
      '2026-02-28T18:30:00.000Z',
    ]);
  });

  it('shows a date as a value named with its label, and sets now in the browser', async () => {
    const { buttons, chosen } = await show('2026-02-10T10:00:00.000Z');

    expect(buttons()[0].getAttribute('aria-label')).toBe(
      'Roast date: 10.02.2026',
    );
    buttons()[0].click();
    await Promise.resolve();
    expect(chosen).toEqual(['2026-03-01T18:30:00.000Z']);
  });

  it('takes the date of the picker on a device', async () => {
    capacitor = true;
    const date = new Date('2026-02-20T10:00:00.000Z');
    pickDate.and.resolveTo({ ok: true, value: { kind: 'chosen', date } });
    const { buttons, chosen } = await show('2026-02-10T10:00:00.000Z');

    buttons()[0].click();
    await new Promise((resolve) => setTimeout(resolve));

    expect(pickDate).toHaveBeenCalledOnceWith(
      new Date('2026-02-10T10:00:00.000Z'),
    );
    expect(chosen).toEqual(['2026-02-20T10:00:00.000Z']);
  });

  it('removes the date with a button named with its label', async () => {
    const { buttons, chosen } = await show('2026-02-10T10:00:00.000Z');

    const remove = buttons()[1];
    expect(remove.textContent?.trim()).toBe('Remove date');
    expect(remove.getAttribute('aria-label')).toBe('Roast date: Remove date');
    remove.click();

    expect(chosen).toEqual(['']);
    expect(pickDate).not.toHaveBeenCalled();
  });

  it('says below the date what is wrong with it, or else what to look at', async () => {
    const { element, buttons, set } = await show('2026-04-01T10:00:00.000Z');
    const note = () => element.querySelector('.note')?.textContent;
    const described = () =>
      document.getElementById(
        buttons()[0].getAttribute('aria-describedby') ?? '',
      )?.textContent;
    expect(note()).toBeUndefined();
    expect(buttons()[0].hasAttribute('aria-describedby')).toBeFalse();

    await set('hint', 'LOOK');
    expect([note(), described()]).toEqual(['LOOK', 'LOOK']);
    expect(element.classList).not.toContain('error');

    await set('error', 'WRONG');
    expect([note(), described()]).toEqual(['WRONG', 'WRONG']);
    expect(element.classList).toContain('error');
  });

  it('puts the quick buttons of 44 below the label at its edge, also where both fit in a line', async () => {
    // The tokens of the app are not loaded here.
    const root = document.documentElement.style;
    const tokens = {
      '--bq-touch-target': '44px',
      '--bq-space-1': '4px',
      '--bq-space-2': '8px',
      '--bq-space-4': '16px',
    };
    Object.entries(tokens).forEach(([name, value]) =>
      root.setProperty(name, value),
    );
    const { element, buttons } = await show('');
    document.body.append(element);
    element.style.width = '600px';
    const label = element.querySelector('.label').getBoundingClientRect();
    const today = buttons()[0].getBoundingClientRect();
    element.remove();
    Object.keys(tokens).forEach((name) => root.removeProperty(name));

    // Below the label, so its focus ring never crosses the label's text.
    expect(today.top).toBeGreaterThanOrEqual(label.bottom - 0.5);
    expect(today.height).toBeGreaterThanOrEqual(44);
    expect(Math.abs(today.left - label.left)).toBeLessThanOrEqual(2);
  });

  it('marks a recognised date', async () => {
    const { element } = await show('2026-02-10T10:00:00.000Z', true);

    expect(element.querySelector('.label')?.textContent).toContain(
      ', recognised',
    );
  });
});
