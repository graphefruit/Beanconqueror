import { provideZonelessChangeDetection, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import de from '../../../../assets/i18n/de.json';
import { BeanListViewParameter } from '../../../../classes/parameter/beanListViewParameter';
import { Settings } from '../../../../classes/settings/settings';
import { IBean } from '../../../../interfaces/bean/iBean';
import { ICardView } from '../../../../interfaces/parameter/iCardView';
import {
  BEAN_CARD_KEYS,
  BeanCardKey,
} from '../../../../stores/beans/bean-field-rows-rules';
import {
  BeanUsage,
  BeanUsageStore,
} from '../../../../stores/beans/bean-usage.store';
import { BeanStore, ingestBean } from '../../../../stores/beans/bean.store';
import { DeepReadonly } from '../../../../stores/core/read-only';
import { BeanCardPreviewComponent } from '../bean-card-preview.component';

function settingsWith(
  keys: readonly BeanCardKey[],
  view?: ICardView<BeanCardKey>,
): Settings {
  const card = new BeanListViewParameter();
  for (const key of BEAN_CARD_KEYS) {
    card[key] = keys.includes(key);
  }
  const settings = new Settings();
  settings.bean_visible_list_view_parameters = card;
  settings.bean_card_view = view;
  return settings;
}

function bean(uuid: string, fields: Partial<IBean>): DeepReadonly<IBean> {
  return ingestBean(
    JSON.stringify({
      ...fields,
      config: { uuid, unix_timestamp: 100 },
    }),
  );
}

const KIAMBU = bean('kiambu', {
  name: 'Kiambu AA',
  roaster: 'The Barn',
  weight: 250,
  rating: 4,
  cost: 16.9,
  roast_range: 3,
  bean_information: [
    { country: 'Kenia', region: 'Kiambu' } as IBean['bean_information'][0],
  ],
});
const GUJI = bean('guji', { name: 'Guji', roaster: 'Five Elephant' });

describe('BeanCardPreviewComponent', () => {
  let fixture: ComponentFixture<BeanCardPreviewComponent>;
  let element: HTMLElement;
  let entries: ReturnType<typeof signal<DeepReadonly<IBean>[]>>;
  let usage: ReturnType<typeof signal<Map<string, BeanUsage>>>;

  beforeEach(() => {
    entries = signal([]);
    usage = signal(new Map());
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideTranslateService(),
        { provide: BeanStore, useValue: { entries } },
        { provide: BeanUsageStore, useValue: { usage } },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', de);
    translate.use('de');
  });

  async function render(settings: Settings): Promise<void> {
    fixture = TestBed.createComponent(BeanCardPreviewComponent);
    fixture.componentRef.setInput('settings', settings);
    await fixture.whenStable();
    element = fixture.nativeElement as HTMLElement;
  }

  const words = (node: Element | null | undefined) =>
    node?.textContent?.replace(/\s+/g, ' ').trim();
  /** "Label value" of each value shown in `scope`. */
  const cells = (scope = '.values') =>
    [...element.querySelectorAll(`${scope} .cell`)].map((cell) =>
      [...cell.children].map(words).join(' '),
    );
  const choose = async (label: string) => {
    [...element.querySelectorAll<HTMLButtonElement>('[role=radio]')]
      .find((chip) => chip.textContent?.trim() === label)
      ?.click();
    await fixture.whenStable();
  };

  it('shows the bean brewed last in standard, the subline and the bar above the values', async () => {
    entries.set([GUJI, KIAMBU]);
    usage.set(
      new Map([
        ['kiambu', { brews: 2, grams: 30, lastBrewAt: 500 }],
        ['guji', { brews: 1, grams: 15, lastBrewAt: 100 }],
      ]),
    );
    await render(
      settingsWith(['roaster', 'country', 'weight', 'rating', 'cost']),
    );

    expect(words(element.querySelector('h2'))).toBe(de.BREW_CARD_PREVIEW_TITLE);
    expect(element.querySelector('.sample')).toBeNull();
    expect(element.querySelector('app-list-row')?.classList).not.toContain(
      'sample-card',
    );
    expect(words(element.querySelector('.title'))).toContain('Kiambu AA');
    expect(words(element.querySelector('app-list-row'))).toContain('The Barn');
    expect(words(element.querySelector('app-list-row'))).toContain('Kenia');
    // 220 of 250 g left: all four segments.
    expect(element.querySelectorAll('.bar .segment.filled').length).toBe(4);
    expect(cells()).toEqual([
      `${de.BREW_DATA_RATING} 4`,
      `${de.BEAN_DATA_COST} 16,9 €`,
    ]);
    expect(element.querySelector('.cell ion-icon.star')).not.toBeNull();
  });

  it('follows the level chosen with the chips', async () => {
    entries.set([KIAMBU]);
    await render(
      settingsWith(['roaster', 'rating', 'roastingDate', 'cost'], {
        compact: ['rating'],
        detailed: ['roast_range'],
      }),
    );

    expect(element.querySelector('app-chip-group')?.getAttribute('class'))
      .withContext('the chips')
      .toContain('levels');
    await choose(de.CARD_LEVEL_COMPACT);
    expect(cells()).toEqual([`${de.BREW_DATA_RATING} 4`]);
    expect(words(element.querySelector('app-list-row'))).not.toContain(
      'The Barn',
    );

    await choose(de.CARD_LEVEL_DETAILED);
    expect(cells()).toEqual([
      `${de.BREW_DATA_RATING} 4`,
      `${de.BEAN_DATA_ROAST_NAME} 3`,
      `${de.BEAN_DATA_COST} 16,9 €`,
    ]);
    expect(element.querySelector('.bar')).toBeNull();
  });

  it('follows a change of the views at once', async () => {
    entries.set([KIAMBU]);
    await render(settingsWith(['rating']));
    expect(cells()).toEqual([`${de.BREW_DATA_RATING} 4`]);

    fixture.componentRef.setInput('settings', settingsWith(['cost']));
    await fixture.whenStable();
    expect(cells()).toEqual([`${de.BEAN_DATA_COST} 16,9 €`]);
  });

  it('opens the card with the values over the view', async () => {
    entries.set([KIAMBU]);
    await render(settingsWith(['rating', 'cost'], { compact: ['rating'] }));
    await choose(de.CARD_LEVEL_COMPACT);
    expect(element.querySelector('[bqExtra]')).toBeNull();

    element.querySelector<HTMLElement>('app-list-row [aria-expanded]')?.click();
    await fixture.whenStable();

    expect(cells('[bqExtra]')).toEqual([`${de.BEAN_DATA_COST} 16,9 €`]);
    expect(
      words(element.querySelector('app-list-row .title .visually-hidden')),
    ).toContain(`${de.BEAN_DATA_COST} 16,9 €`);
  });

  it('shows example values without a bean and says so', async () => {
    await render(
      settingsWith(['roaster', 'country', 'weight', 'rating', 'roastingDate']),
    );

    expect(words(element.querySelector('.sample'))).toBe(
      de.BEAN_CARD_PREVIEW_SAMPLE,
    );
    expect(element.querySelector('app-list-row')?.classList).toContain(
      'sample-card',
    );
    expect(words(element.querySelector('.title'))).toContain(
      de.BREW_CARD_PREVIEW_BEAN,
    );
    const card = words(element.querySelector('app-list-row'));
    expect(card).toContain(de.BEAN_CARD_PREVIEW_ROASTER);
    expect(card).toContain(de.BEAN_CARD_PREVIEW_COUNTRY);
    expect(cells()).toEqual([
      `${de.BREW_DATA_RATING} 4`,
      `${de.BEAN_SORT_BEAN_AGE} 12 Tage`,
    ]);
    expect(element.querySelectorAll('.bar .segment.filled').length).toBe(4);
  });

  it('shows the example values in the language of the app', async () => {
    await render(settingsWith(['roaster']));
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', {
      BREW_CARD_PREVIEW_BEAN: 'Example bean',
      BEAN_CARD_PREVIEW_ROASTER: 'Example roastery',
    });
    translate.use('en');
    await fixture.whenStable();

    expect(words(element.querySelector('app-list-row'))).toContain(
      'Example roastery',
    );
  });
});
