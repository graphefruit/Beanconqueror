import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import moment from 'moment';

import de from '../../../../assets/i18n/de.json';
import { Settings } from '../../../../classes/settings/settings';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { BrewDayHeadComponent } from '../brew-day-head.component';

/** 14 December 2026, 10:00 local time. */
const TODAY = new Date(2026, 11, 14, 10).getTime();
const seconds = (date: Date) => date.getTime() / 1000;

describe('BrewDayHeadComponent', () => {
  let fixture: ComponentFixture<BrewDayHeadComponent>;
  const settings = signal(
    Object.assign(new Settings(), { date_format: 'DD.MM.YYYY' }),
  );

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function show(
    kind: 'month' | 'day',
    at: Date,
    values: { count?: number; first?: boolean } = {},
  ): void {
    fixture.componentRef.setInput('kind', kind);
    fixture.componentRef.setInput('at', seconds(at));
    fixture.componentRef.setInput('today', TODAY);
    fixture.componentRef.setInput('count', values.count ?? 0);
    fixture.componentRef.setInput('first', values.first ?? false);
    fixture.detectChanges();
  }

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: SettingsStore, useValue: { settings } },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', de);
    translate.use('de');
    fixture = TestBed.createComponent(BrewDayHeadComponent);
  });

  /** The head as shown: without what only a screen reader gets. */
  function shown(): string {
    const head = element().querySelector('h3').cloneNode(true) as HTMLElement;
    head
      .querySelectorAll('.visually-hidden')
      .forEach((hidden) => hidden.remove());
    return head.textContent.replace(/\s+/g, ' ').trim();
  }

  it('names today and yesterday with their date, an older day in the date format of the settings, with its count', () => {
    show('day', new Date(2026, 11, 14, 7), { count: 3 });
    expect(shown()).toBe('Heute · 14.12.2026');
    // Said with a pause instead of the dot.
    const said = element().querySelector('h3').cloneNode(true) as HTMLElement;
    said
      .querySelectorAll('[aria-hidden="true"]')
      .forEach((dot) => dot.remove());
    expect(said.textContent.replace(/\s+/g, ' ').trim()).toBe(
      'Heute, 14.12.2026',
    );
    expect(element().querySelector('.count').textContent).toBe('3 Brühungen');
    show('day', new Date(2026, 11, 13, 22), { count: 1 });
    expect(shown()).toBe('Gestern · 13.12.2026');
    expect(element().querySelector('.count').textContent).toBe('1 Brühung');
    show('day', new Date(2026, 11, 12, 9));
    expect(shown()).toBe('12.12.2026');
    settings.set(Object.assign(new Settings(), { date_format: 'MM/DD/YYYY' }));
    fixture.detectChanges();
    expect(shown()).toBe('12/12/2026');
  });

  it('names the month as a heading above the days, the first one only read out', () => {
    // As the app sets it for its language; other specs keep theirs.
    const before = moment.locale();
    moment.locale('en');
    try {
      show('month', new Date(2026, 10, 30));
      const heading = element().querySelector('h2');
      expect(heading.textContent.trim()).toBe('November 2026');
      expect(heading.classList).not.toContain('visually-hidden');
      show('month', new Date(2026, 11, 14), { first: true });
      expect(element().querySelector('h2').classList).toContain(
        'visually-hidden',
      );
    } finally {
      moment.locale(before);
    }
  });
});
