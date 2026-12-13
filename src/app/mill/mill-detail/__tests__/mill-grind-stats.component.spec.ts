import { provideZonelessChangeDetection, signal } from '@angular/core';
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
import { MillFormFocus } from '../../mill-form/mill-form.component';
import { MillGrindStatsComponent } from '../mill-grind-stats.component';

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

describe('MillGrindStatsComponent', () => {
  let brews: Record<string, unknown>[];
  let settings: ReturnType<typeof signal<ISettings>>;
  let showAssociatedBrews: jasmine.Spy;

  beforeEach(() => {
    brews = [];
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
          useValue: {
            entries: signal([
              { config: { uuid: 'guji' }, name: 'Guji' },
              { config: { uuid: 'kenia' }, name: 'Kenia' },
            ]),
          },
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
      'Guji, V60, 4 brews, 22 to 25 clicks, mostly 24 clicks, best brew 4.5 of 5 stars at 24 clicks, show brews',
    ]);
    expect(texts(element, 'button.line .top > *')).toEqual([
      'Guji',
      'mostly 24',
    ]);
    expect(texts(element, 'button.line .bottom > *')).toEqual([
      'V60 · 4×',
      '22–25 · best ★ 4.5 at 24',
    ]);
    // A list, not a slider (V5 T10): no bar, no axis, no legend of marks.
    for (const drawn of ['.track', '.range', '.dot', '.axis', '.legend']) {
      expect(element.querySelector(drawn)).withContext(drawn).toBeNull();
    }
    // No chips for a single preparation.
    expect(element.querySelector('app-chip-group')).toBeNull();
  });

  it('shows and says a range of one setting as that setting', async () => {
    brews = [brew({ grind_size: '14' }), brew({ grind_size: '14' })];
    const fixture = await render(entry({}));
    const element = fixture.nativeElement as HTMLElement;

    expect(texts(element, 'button.line .bottom > *')).toEqual([
      'V60 · 2×',
      '14',
    ]);
    expect(texts(element, 'button.line .visually-hidden')).toEqual([
      'Guji, V60, 2 brews, 14 clicks, mostly 14 clicks, show brews',
    ]);
  });

  it('chooses a preparation by its chip', async () => {
    brews = [
      brew({ grind_size: '24' }),
      brew({ method_of_preparation: 'aero', bean: 'kenia', grind_size: '12' }),
      brew({ method_of_preparation: 'aero', bean: 'kenia', grind_size: '14' }),
    ];
    const fixture = await render(entry({}));
    const element = fixture.nativeElement as HTMLElement;

    expect(texts(element, '[role="radio"]')).toEqual([
      'All · 3',
      'AeroPress · 2',
      'V60 · 1',
    ]);
    element.querySelectorAll<HTMLElement>('[role="radio"]')[2].click();
    await fixture.whenStable();
    expect(texts(element, 'button.line .bean')).toEqual(['Guji']);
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

    expect(texts(element, 'h3')).toEqual(['Original', 'Red Clix']);
    expect(texts(element, 'button.line .visually-hidden')[1]).toContain(
      'burrs Red Clix, 1 brew, 38 clicks, mostly 38 clicks',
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
    root.setProperty('--bq-border-subtle', 'gray');
    const fixture = await render(entry({}));
    const lines = [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll('.line'),
    ].map((line) => getComputedStyle(line));

    expect(lines.length).toBe(2);
    expect(lines.map((line) => line.borderTopWidth)).toEqual(['0px', '1px']);
    expect(lines.map((line) => line.borderBottomWidth)).toEqual(['0px', '0px']);
    root.removeProperty('--bq-border-subtle');
  });

  it('says when the grinder has no brews', async () => {
    const fixture = await render(entry({}));
    expect(
      texts(fixture.nativeElement as HTMLElement, '.bq-card .note'),
    ).toEqual(['No brews with this grinder yet.']);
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

    expect(texts(element, '.best-value')).toEqual([
      '21 · 70/100',
      '20 · 90/100',
      'fine · 80/100',
    ]);
    const said = texts(element, 'ion-label .visually-hidden');
    expect(said[0]).toMatch(
      /^Guji, V60, .+, marked as best brew, Grind size 21 clicks, 70 of 100$/,
    );
    // Not the best of its bean and preparation, still named by them.
    expect(said[1]).toMatch(/^Guji, V60, /);
    expect(texts(element, '.best-text')[1]).toMatch(/^Guji V60 · /);
  });
});
