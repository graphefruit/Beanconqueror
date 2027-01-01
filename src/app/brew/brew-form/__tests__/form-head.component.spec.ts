import { TestBed, type ComponentFixture } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import english from '../../../../assets/i18n/en.json';
import { buttonsIn, tap } from '../../../../test-utils/tap';
import { FormHeadComponent } from '../form-head.component';
import type { HeadLine } from '../head-line';
import type { Told } from '../told';

describe('the title row of the form', () => {
  let fixture: ComponentFixture<FormHeadComponent>;
  let element: HTMLElement;
  let told: Told[];

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', english);
    translate.use('en');
    fixture = TestBed.createComponent(FormHeadComponent);
    fixture.componentRef.setInput('title', 'New brew');
    element = fixture.nativeElement as HTMLElement;
    told = [];
    fixture.componentInstance.told.subscribe((one) => told.push(one));
    await fixture.whenStable();
  });

  const shows = async (line: HeadLine) => {
    fixture.componentRef.setInput('line', line);
    await fixture.whenStable();
  };

  it('has the title as its heading, ✕ first and "…" last', () => {
    expect(element.querySelector('h1')?.textContent).toBe('New brew');
    expect(buttonsIn(element).map(({ name }) => name)).toEqual([
      'Close',
      'Brew options',
    ]);

    tap(element, 'Close');
    tap(element, 'Brew options');

    expect(told).toEqual([{ do: 'close' }, { do: 'open', sheet: 'menu' }]);
  });

  it('has "Save" as a word as long as nothing else saves', async () => {
    fixture.componentRef.setInput('saves', true);
    await fixture.whenStable();

    tap(element, 'Save');

    expect(told).toEqual([{ do: 'save' }]);
  });

  it('shows a tick in the place of "Save" once the brew is stored', async () => {
    fixture.componentRef.setInput('saves', true);
    const tick = () => element.querySelector('app-head-save ion-icon');
    for (const progress of [undefined, 'runs'] as const) {
      fixture.componentRef.setInput('progress', progress);
      await fixture.whenStable();
      expect(tick()).withContext(`${progress}`).toBeNull();
    }

    fixture.componentRef.setInput('progress', 'done');
    await fixture.whenStable();

    expect(tick()).not.toBeNull();
    // The word is still there for its room, and nothing is read out for the tick.
    expect(element.querySelector('app-head-save .word').textContent).toBe(
      'Save',
    );
    expect(tick().getAttribute('aria-hidden')).toBe('true');
  });

  it('says below the title where the values come from, and what was left out', async () => {
    await shows({
      text: 'Filled in like today, 07:42',
      without: 'without Kiambu AA (archived)',
      leadsTo: { do: 'open', sheet: 'sources' },
    });
    const line = element.querySelector<HTMLElement>('app-head-line button');

    expect(line?.textContent).toBe(
      'Filled in like today, 07:42, without Kiambu AA (archived)',
    );
    expect(line?.getAttribute('aria-haspopup')).toBe('dialog');

    line?.click();
    expect(told).toEqual([{ do: 'open', sheet: 'sources' }]);
  });

  it('leads back into the live view of a brew that is recorded, which is no dialog', async () => {
    await shows({
      text: 'Recording · Live',
      leadsTo: { do: 'live' },
      isRecording: true,
    });
    const line = element.querySelector<HTMLElement>('app-head-line button');

    expect(line?.querySelector('.recording')).not.toBeNull();
    expect(line?.hasAttribute('aria-haspopup')).toBeFalse();
    line?.click();
    expect(told).toEqual([{ do: 'live' }]);
  });

  it('takes the focus with its title once the line leads nowhere any more', async () => {
    // Another form can lie below this one.
    const below = document.createElement('h1');
    below.id = 'brew-form-title';
    below.tabIndex = -1;
    document.body.append(below, element);
    element.classList.add('bq-page');
    const recording: HeadLine = {
      text: 'Recording · Live',
      leadsTo: { do: 'live' },
      isRecording: true,
    };
    await shows(recording);
    element.querySelector<HTMLElement>('app-head-line button')?.focus();
    await shows({ text: 'today, 10:46' });
    expect(document.activeElement).toBe(element.querySelector('h1'));

    // Whoever is somewhere else stays there.
    await shows(recording);
    const field = document.createElement('input');
    element.append(field);
    field.focus();
    await shows({ text: 'today, 10:46' });
    expect(document.activeElement).toBe(field);
    below.remove();
    element.remove();
  });

  it('only shows a line that leads nowhere', async () => {
    await shows({ text: 'today, 09:41' });

    expect(element.querySelector('app-head-line')).toBeNull();
    expect(element.textContent).toContain('today, 09:41');
  });
});
