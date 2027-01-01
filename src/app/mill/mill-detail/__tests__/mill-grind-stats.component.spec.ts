import {
  Component,
  provideZonelessChangeDetection,
  signal,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import en from '../../../../assets/i18n/en.json';
import { Mill } from '../../../../classes/mill/mill';
import { Settings } from '../../../../classes/settings/settings';
import { IMill, IMillBurr } from '../../../../interfaces/mill/iMill';
import { ISettings } from '../../../../interfaces/settings/iSettings';
import { UIBrewHelper } from '../../../../services/uiBrewHelper';
import { BeanStore } from '../../../../stores/beans/bean.store';
import { BrewUsageStore } from '../../../../stores/brews/brew-usage.store';
import { freezeInDev } from '../../../../stores/core/read-only';
import { PreparationStore } from '../../../../stores/preparations/preparation.store';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { HEADING_OFFSET } from '../../../settings/group/section-title.component';
import { MillFormFocus } from '../../mill-form/mill-form.component';
import { MillGrindStatsComponent } from '../mill-grind-stats.component';
import { MillStatsView } from '../mill-stats-view';

const CLICKS = { kind: 'clicks' as const, step: 1, min: 0, max: 40 };

function entry(fields: Partial<IMill>) {
  const mill = new Mill();
  mill.name = 'C40';
  mill.config.uuid = 'c40';
  mill.config.unix_timestamp = 1;
  mill.grind_scale = CLICKS;
  Object.assign(mill, fields);
  return freezeInDev(JSON.parse(JSON.stringify(mill)) as IMill);
}

let count = 0;
function brew(values: Record<string, unknown>) {
  count++;
  return {
    config: { uuid: `b${count}`, unix_timestamp: 1_700_000_000 + count },
    mill: 'c40',
    bean: 'guji',
    method_of_preparation: 'v60',
    grind_size: '24',
    rating: 0,
    best_brew: false,
    ...values,
  };
}

function bean(uuid: string, name: string, values: object = {}) {
  return { config: { uuid }, name, finished: false, ...values };
}

/** The right column of a wide tablet, below the title of its entry. */
@Component({
  imports: [MillGrindStatsComponent],
  providers: [{ provide: HEADING_OFFSET, useValue: 1 }, MillStatsView],
  template: `@if (mill(); as shown) {
    <app-mill-grind-stats [mill]="shown" />
  }`,
})
class ColumnComponent {
  public readonly mill = signal<ReturnType<typeof entry> | undefined>(
    undefined,
  );
}

describe('MillGrindStatsComponent', () => {
  let brews: Record<string, unknown>[];
  let settings: ReturnType<typeof signal<ISettings>>;
  let showAssociatedBrews: jasmine.Spy;
  let beans: ReturnType<typeof signal<object[]>>;

  beforeEach(() => {
    brews = [];
    beans = signal([bean('guji', 'Guji'), bean('kenia', 'Kenia')]);
    settings = signal<ISettings>(new Settings());
    showAssociatedBrews = jasmine
      .createSpy('showAssociatedBrews')
      .and.resolveTo();
    TestBed.configureTestingModule({
      imports: [MillGrindStatsComponent],
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        { provide: BrewUsageStore, useValue: { storedBrewsOf: () => brews } },
        {
          provide: BeanStore,
          useValue: { entries: beans },
        },
        {
          provide: PreparationStore,
          useValue: {
            entries: signal([
              { config: { uuid: 'v60' }, name: 'V60' },
              { config: { uuid: 'aero' }, name: 'AeroPress' },
            ]),
          },
        },
        { provide: SettingsStore, useValue: { settings } },
        { provide: UIBrewHelper, useValue: { showAssociatedBrews } },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.use('en');
  });

  async function render(mill: ReturnType<typeof entry>) {
    const fixture = TestBed.createComponent(MillGrindStatsComponent);
    fixture.componentRef.setInput('mill', mill);
    await fixture.whenStable();
    return fixture;
  }

  const texts = (element: HTMLElement, selector: string) =>
    [...element.querySelectorAll(selector)].map(
      (one) => one.textContent?.replace(/\s+/g, ' ').trim() ?? '',
    );

  it('says each row with the numbers it shows', async () => {
    settings.set({ ...new Settings(), brew_rating_steps: 0.5 });
    brews = [
      brew({ grind_size: '22' }),
      brew({ grind_size: '24' }),
      brew({ grind_size: '24', rating: 4.5 }),
      brew({ grind_size: '25' }),
    ];
    const fixture = await render(entry({}));
    const element = fixture.nativeElement as HTMLElement;

    expect(texts(element, 'button.line .visually-hidden')).toEqual([
      'Guji, V60, 4 brews, last 25 clicks, 22 to 25 clicks, mostly 24 clicks, best brew 4.5 of 5 stars at 24 clicks, show brews',
    ]);
    expect(texts(element, 'button.line > :is(.bean, .last)')).toEqual([
      'Guji',
      'last 25',
    ]);
    expect(texts(element, 'button.line .use > *')).toEqual([
      'V60 · 4× · 22–25, mostly 24',
      '★ 4.5 at 24',
    ]);
    // A list, not a slider: no bar, no axis, no legend of marks.
    for (const drawn of ['.track', '.range', '.dot', '.axis', '.legend']) {
      expect(element.querySelector(drawn)).withContext(drawn).toBeNull();
    }
    // No chips for a single preparation.
    expect(element.querySelector('app-filter-strip')).toBeNull();
  });

  it('shows and says a range of one setting as that setting', async () => {
    brews = [brew({ grind_size: '14' }), brew({ grind_size: '14' })];
    const fixture = await render(entry({}));
    const element = fixture.nativeElement as HTMLElement;

    expect(texts(element, 'button.line .use > *')).toEqual(['V60 · 2× · 14']);
    expect(texts(element, 'button.line .visually-hidden')).toEqual([
      'Guji, V60, 2 brews, last 14 clicks, 14 clicks, show brews',
    ]);
  });

  it('chooses a preparation by its chip', async () => {
    brews = [
      brew({ grind_size: '24' }),
      brew({ method_of_preparation: 'aero', bean: 'kenia', grind_size: '12' }),
      brew({ method_of_preparation: 'aero', bean: 'guji', grind_size: '14' }),
      brew({ method_of_preparation: 'aero', bean: 'kenia', grind_size: '14' }),
    ];
    const fixture = await render(entry({}));
    const element = fixture.nativeElement as HTMLElement;

    expect(texts(element, '[role="radio"]')).toEqual([
      'All 3',
      'AeroPress 2',
      'V60 1',
    ]);
    element.querySelectorAll<HTMLElement>('[role="radio"]')[1].click();
    await fixture.whenStable();
    expect(texts(element, 'button.line .bean')).toEqual(['Kenia', 'Guji']);
  });

  it('falls back to all when the chosen preparation has no row left', async () => {
    beans.update((all) => [...all, bean('huila', 'Huila')]);
    brews = [
      brew({}),
      brew({ method_of_preparation: 'aero', bean: 'kenia' }),
      brew({ method_of_preparation: 'chemex', bean: 'huila' }),
    ];
    const fixture = await render(entry({}));
    const element = fixture.nativeElement as HTMLElement;
    const chosen = () => texts(element, '[aria-checked="true"]');
    [...element.querySelectorAll<HTMLElement>('[role="radio"]')]
      .find((chip) => chip.textContent?.includes('AeroPress'))
      ?.click();
    await fixture.whenStable();
    expect(chosen()).toEqual(['AeroPress 1']);

    beans.set([
      bean('guji', 'Guji'),
      bean('kenia', 'Kenia', { finished: true }),
      bean('huila', 'Huila'),
    ]);
    await fixture.whenStable();
    expect(chosen()).toEqual(['All 2']);
    expect(texts(element, 'button.line .bean')).toEqual(['Huila', 'Guji']);
  });

  it('shows beans in stock, further ones and frozen ones under a heading each, no archived or deleted ones', async () => {
    const names = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
    beans.set([
      ...names.map((name) => bean(name, name.toUpperCase())),
      bean('ice', 'Ice', { frozenDate: '2026-01-01T08:00:00.000Z' }),
      bean('past', 'Past', { finished: true }),
    ]);
    brews = ['past', 'gone', 'ice', ...names].map((uuid) =>
      brew({ bean: uuid, rating: uuid === 'past' ? 5 : 0 }),
    );
    // A preparation with brews of an archived bean only gets no chip.
    brews.push(brew({ bean: 'past', method_of_preparation: 'aero' }));
    const fixture = await render(entry({}));
    const element = fixture.nativeElement as HTMLElement;

    expect(texts(element, 'button.line .bean')).toEqual([
      'G',
      'F',
      'E',
      'D',
      'C',
    ]);
    const folds = () => [
      ...element.querySelectorAll<HTMLButtonElement>('h3 button'),
    ];
    expect(folds().map((fold) => fold.ariaExpanded)).toEqual([
      'false',
      'false',
    ]);
    expect(texts(element, 'h3 .visually-hidden')).toEqual([
      'More, 2 entries',
      'Frozen, 1 entry',
    ]);
    folds().forEach((fold) => fold.click());
    await fixture.whenStable();
    expect(texts(element, 'button.line .bean').slice(5)).toEqual([
      'B',
      'A',
      'Ice',
    ]);
    expect(element.querySelector('app-filter-strip')).toBeNull();
    // The best brews are those of all beans.
    expect(texts(element, '.best .bean')[0]).toBe('Past');
  });

  it('says that all beans are archived, of the grinder or of its burrs', async () => {
    beans.set([
      bean('guji', 'Guji', { finished: true }),
      bean('kenia', 'Kenia'),
    ]);
    brews = [brew({})];
    let fixture = await render(entry({}));
    const notes = () => texts(fixture.nativeElement as HTMLElement, 'p.text');
    const unfold = async () => {
      (fixture.nativeElement as HTMLElement)
        .querySelectorAll<HTMLElement>('h3 [aria-expanded="false"]')
        .forEach((key) => key.click());
      await fixture.whenStable();
    };
    expect(notes()).toEqual(['All beans of this grinder are archived.']);
    // All its brews stay one tap away.
    const all = (
      fixture.nativeElement as HTMLElement
    ).querySelector<HTMLElement>('.all-brews');
    expect(texts(all, '.visually-hidden')).toEqual([
      'Brews: 1, show all brews of this grinder',
    ]);
    all.click();
    expect(showAssociatedBrews).toHaveBeenCalledOnceWith('c40', 'mill');

    const burrs = ['c40', 'ssp', 'new'].map((uuid): IMillBurr => ({
      config: { uuid, unix_timestamp: 1 },
      name: uuid,
      archived: false,
    }));
    brews.push(brew({ mill_burr: 'ssp', bean: 'kenia' }));
    fixture = await render(entry({ burrs }));
    await unfold();
    expect(notes()).toEqual([
      'All beans of these burrs are archived.',
      'No brews with these burrs yet.',
    ]);
  });

  it('shows a last setting that is text or was entered before an empty one', async () => {
    brews = [
      brew({ grind_size: '24' }),
      brew({ grind_size: ' 24 fine ' }),
      brew({ grind_size: '' }),
      brew({ bean: 'kenia', grind_size: '' }),
    ];
    const fixture = await render(entry({}));
    const element = fixture.nativeElement as HTMLElement;
    expect(texts(element, 'button.line .visually-hidden')).toEqual([
      'Kenia, V60, 1 brew, show brews',
      'Guji, V60, 3 brews, last 24 fine, 24 clicks, show brews',
    ]);
    expect(texts(element, 'button.line .last')).toEqual(['last 24 fine']);
    expect(texts(element, 'button.line .counts')).toEqual([
      'V60 · 1×',
      'V60 · 3× · 24',
    ]);
    expect(element.querySelector('.wordy')).toBeNull();
  });

  it('puts a last setting in so many words below the bean, not as a figure that cannot break', async () => {
    brews = [
      brew({ grind_size: '24' }),
      brew({ grind_size: 'between 3 and 4' }),
    ];
    const element = (await render(entry({}))).nativeElement as HTMLElement;
    const top = (selector: string) =>
      element.querySelector(selector).getBoundingClientRect();

    expect(texts(element, '.wordy .last')).toEqual(['last between 3 and 4']);
    expect(element.querySelector('.last .bq-figure')).toBeNull();
    expect(top('.last').top).toBeGreaterThanOrEqual(top('.bean').bottom);
  });

  it('tells a long last setting by what it shows, not by a unit stored with it', async () => {
    brews = [brew({ grind_size: '24.0 clicks', rating: 4 })];
    const element = (await render(entry({}))).nativeElement as HTMLElement;

    expect(texts(element, 'button.line .last')).toEqual(['last 24']);
    expect(element.querySelector('.wordy')).toBeNull();
  });

  it('names a row of text settings as such', async () => {
    brews = [brew({ grind_size: 'fine' })];
    const element = (await render(entry({}))).nativeElement as HTMLElement;

    expect(texts(element, 'button.line .counts')).toEqual([
      'V60 · 1× · grind sizes as text',
    ]);
  });

  it('has a chip of their own for brews without a preparation', async () => {
    brews = [
      brew({}),
      brew({ bean: 'kenia' }),
      brew({ method_of_preparation: '' }),
    ];
    const fixture = await render(entry({}));
    const element = fixture.nativeElement as HTMLElement;
    const chosen = () => texts(element, '[aria-checked="true"]');
    expect(chosen()).toEqual(['All 3']);

    element.querySelectorAll<HTMLElement>('[role="radio"]')[2].click();
    await fixture.whenStable();
    expect(chosen()).toEqual(['Unknown 1']);
    expect(texts(element, 'button.line .counts')).toEqual([
      'Unknown · 1× · 24',
    ]);
  });

  it('is as it was left once the form has closed in its column', async () => {
    beans.update((all) => [
      ...all,
      bean('ice', 'Ice', { frozenDate: '2026-01-01T08:00:00.000Z' }),
    ]);
    brews = [
      brew({}),
      brew({ bean: 'ice' }),
      brew({ method_of_preparation: 'aero' }),
    ];
    const column = TestBed.createComponent(ColumnComponent);
    const element = column.nativeElement as HTMLElement;
    const show = async (mill: ReturnType<typeof entry> | undefined) => {
      column.componentInstance.mill.set(mill);
      await column.whenStable();
    };
    const state = () => [
      ...texts(element, '[aria-checked="true"]'),
      ...[...element.querySelectorAll('[aria-expanded]')].map(
        (key) => key.ariaExpanded,
      ),
    ];
    await show(entry({}));
    element.querySelectorAll<HTMLElement>('[role="radio"]')[1].click();
    element.querySelector<HTMLElement>('[aria-expanded="false"]').click();
    await column.whenStable();
    expect(state()).toEqual(['V60 2', 'true']);

    await show(undefined);
    await show(entry({}));
    expect(state()).toEqual(['V60 2', 'true']);

    // Each grinder has its own.
    brews = brews.map((one) => ({ ...one, mill: 'ek' }));
    await show(entry({ config: { uuid: 'ek', unix_timestamp: 1 } }));
    expect(state()).toEqual(['All 3', 'false']);
  });

  it('opens the brews of a row, narrowed to its bean, preparation and burrs', async () => {
    brews = [brew({})];
    const fixture = await render(entry({}));

    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLElement>('button.line')
      .click();

    expect(showAssociatedBrews).toHaveBeenCalledOnceWith('c40', 'mill', {
      narrowing: { bean: 'guji', preparation: 'v60', burr: 'c40' },
      label: 'C40 · Guji · V60',
    });
  });

  it('heads the rows of each set of burrs, read in the scale of the grinder', async () => {
    const burrs: IMillBurr[] = [
      {
        config: { uuid: 'c40', unix_timestamp: 1 },
        name: 'Original',
        archived: false,
      },
      {
        config: { uuid: 'rc', unix_timestamp: 2 },
        name: 'Red Clix',
        archived: false,
      },
    ];
    brews = [
      brew({ grind_size: '24' }),
      brew({ mill_burr: 'rc', grind_size: '38' }),
    ];
    const fixture = await render(entry({ burrs }));
    const element = fixture.nativeElement as HTMLElement;

    expect(texts(element, 'h3 .visually-hidden')).toEqual([
      'Original, 1 entry, installed',
      'Red Clix, 1 entry',
    ]);
    expect(texts(element, 'button.line').length).toBe(1);
    element.querySelector<HTMLElement>('[aria-expanded="false"]').click();
    await fixture.whenStable();
    expect(texts(element, 'button.line .visually-hidden')[1]).toContain(
      'burrs Red Clix, 1 brew, last 38 clicks, 38 clicks, show brews',
    );
  });

  it('offers to set up a scale instead of statistics of free text', async () => {
    brews = [brew({ grind_size: 'fine' })];
    const fixture = await render(entry({ grind_scale: { kind: 'text' } }));
    const asked: MillFormFocus[] = [];
    fixture.componentInstance.edit.subscribe((focus) => asked.push(focus));
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('button.line')).toBeNull();
    element.querySelector<HTMLElement>('ion-item').click();
    expect(asked).toEqual(['scale']);
  });

  it('draws lines only between its rows, none below the last', async () => {
    brews = [brew({}), brew({ bean: 'kenia' })];
    // The tokens of the app are not loaded here.
    const root = document.documentElement.style;
    root.setProperty('--bq-card-line', 'gray');
    const fixture = await render(entry({}));
    const lines = [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll('.line'),
    ].map((line) => getComputedStyle(line));

    expect(lines.length).toBe(2);
    expect(lines.map((line) => line.borderTopWidth)).toEqual(['0px', '1px']);
    expect(lines.map((line) => line.borderBottomWidth)).toEqual(['0px', '0px']);
    root.removeProperty('--bq-card-line');
  });

  it('says when the grinder has no brews', async () => {
    const fixture = await render(entry({}));
    expect(texts(fixture.nativeElement as HTMLElement, 'p.text')).toEqual([
      'No brews with this grinder yet.',
    ]);
  });

  it('lists the three best brews, the trophy first, with the rating of the settings', async () => {
    settings.set({ ...new Settings(), brew_rating: 100, brew_rating_steps: 1 });
    brews = [
      brew({ rating: 90, grind_size: '20' }),
      brew({ rating: 70, best_brew: true, grind_size: '21' }),
      brew({ rating: 80, grind_size: 'fine' }),
      brew({ rating: 60 }),
    ];
    const fixture = await render(entry({}));
    const element = fixture.nativeElement as HTMLElement;

    expect(texts(element, '.best .bq-figure')).toEqual([
      '21 clicks',
      '20 clicks',
      'fine',
    ]);
    // One gap before the unit, as in the head.
    expect(element.querySelector('.best .bq-figure').textContent).toBe(
      '21\u00a0clicks',
    );
    expect(texts(element, '.best app-star-text')).toEqual([
      '70/100',
      '90/100',
      '80/100',
    ]);
    const said = texts(element, '.best .visually-hidden');
    expect(said[0]).toMatch(
      /^Guji, V60, .+, marked as best brew, Grind size 21 clicks, 70 of 100$/,
    );
    // Not the best of its bean and preparation, still named by them.
    expect(said[1]).toMatch(/^Guji, V60, /);
    expect(texts(element, '.best .hint:not(app-star-text)')[1]).toMatch(
      /^V60 · /,
    );
    expect(texts(element, '.best .hint:not(app-star-text)')[0]).toMatch(
      /^Trophy · V60 · /,
    );
  });

  it('leaves out the rating of a best brew without one, shown and said', async () => {
    brews = [
      brew({ best_brew: true, grind_size: 'fine' }),
      brew({ rating: 4, grind_size: '20' }),
    ];
    const fixture = await render(entry({}));
    const element = fixture.nativeElement as HTMLElement;

    expect(texts(element, '.best .bq-figure')).toEqual(['fine', '20 clicks']);
    expect(texts(element, '.best app-star-text')).toEqual(['★ 4']);
    expect(texts(element, '.best .visually-hidden')[0]).toMatch(
      /, Grind size fine$/,
    );
  });

  it('folds five sets of burrs but the installed ones, and the fold of each choice of the strip on its own', async () => {
    const burrs = ['c40', 'b', 'c', 'd', 'e'].map((uuid): IMillBurr => ({
      config: { uuid, unix_timestamp: 1 },
      name: uuid.toUpperCase(),
      archived: uuid === 'e',
      ...(uuid === 'b' ? { installed_at: 5 } : {}),
    }));
    brews = [
      ...burrs.map(({ config }) => brew({ mill_burr: config.uuid })),
      brew({ mill_burr: 'd', method_of_preparation: 'aero', bean: 'kenia' }),
    ];
    const fixture = await render(entry({ burrs }));
    const element = fixture.nativeElement as HTMLElement;
    const state = () =>
      [...element.querySelectorAll<HTMLButtonElement>('h3 button')].map(
        (key) =>
          `${key.querySelector('.visually-hidden').textContent} ${key.ariaExpanded}`,
      );
    const whole = [
      'B, 1 entry, installed true',
      'C40, 1 entry false',
      'C, 1 entry false',
      'D, 2 entries false',
      'E, 1 entry, archived false',
    ];
    expect(state()).toEqual(whole);
    // "archived" goes without the dot of what is in use.
    expect(texts(element, '.note.quiet')).toEqual(['archived']);

    const chips = element.querySelectorAll<HTMLElement>('[role="radio"]');
    chips[2].click();
    await fixture.whenStable();
    // The installed ones have no row here, so the first ones are open.
    expect(state()).toEqual(['D, 1 entry true']);
    chips[0].click();
    await fixture.whenStable();
    expect(state()).toEqual(whole);

    element.querySelectorAll<HTMLElement>('h3 button')[2].click();
    await fixture.whenStable();
    chips[1].click();
    await fixture.whenStable();
    chips[0].click();
    await fixture.whenStable();
    expect(state()[2]).toBe('C, 1 entry true');
  });

  it('has its headings in steps, one lower beside the list', async () => {
    const burrs = ['c40', 'b'].map((uuid): IMillBurr => ({
      config: { uuid, unix_timestamp: 1 },
      name: uuid,
      archived: false,
    }));
    beans.update((all) => [
      ...all,
      bean('ice', 'Ice', { frozenDate: '2026-01-01T08:00:00.000Z' }),
    ]);
    brews = [brew({ rating: 4 }), brew({ bean: 'ice' })];
    const levels = (element: HTMLElement) =>
      [...element.querySelectorAll('h2, h3, h4, h5')].map(
        (heading) => heading.tagName,
      );
    const page = await render(entry({ burrs }));
    expect(levels(page.nativeElement as HTMLElement)).toEqual([
      'H2',
      'H3',
      'H4',
      'H3',
      'H2',
    ]);

    const column = TestBed.createComponent(ColumnComponent);
    column.componentInstance.mill.set(entry({ burrs }));
    await column.whenStable();
    expect(levels(column.nativeElement as HTMLElement)).toEqual([
      'H3',
      'H4',
      'H5',
      'H4',
      'H3',
    ]);
  });
});
