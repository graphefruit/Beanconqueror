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
import { SettingsStore } from '../../../../stores/settings/settings.store';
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

function bean(uuid: string, fields: object): DeepReadonly<IBean> {
  return ingestBean(
    JSON.stringify({ ...fields, config: { uuid, unix_timestamp: 100 } }),
  );
}

const KIAMBU = bean('kiambu', {
  name: 'Kiambu AA',
  roaster: 'The Barn',
  weight: 250,
  rating: 4,
  cost: 16.9,
  roast_range: 3,
  favourite: true,
  bean_information: [{ country: 'Kenia', region: 'Kiambu' }],
});
const GUJI = bean('guji', { name: 'Guji', roaster: 'Five Elephant' });

describe('BeanCardPreviewComponent', () => {
  let fixture: ComponentFixture<BeanCardPreviewComponent>;
  let element: HTMLElement;
  let entries: ReturnType<typeof signal<DeepReadonly<IBean>[]>>;
  let usage: ReturnType<typeof signal<Map<string, BeanUsage>>>;
  let settings: ReturnType<typeof signal<Settings>>;

  beforeEach(() => {
    entries = signal([]);
    usage = signal(new Map());
    settings = signal(new Settings());
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideTranslateService(),
        { provide: BeanStore, useValue: { entries } },
        { provide: BeanUsageStore, useValue: { usage } },
        { provide: SettingsStore, useValue: { settings } },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', de);
    translate.use('de');
  });

  async function render(): Promise<void> {
    fixture = TestBed.createComponent(BeanCardPreviewComponent);
    await fixture.whenStable();
    element = fixture.nativeElement as HTMLElement;
  }

  const words = (node: Element | null | undefined) =>
    node?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const card = () => element.querySelector('app-bean-card');
  const choose = async (label: string) => {
    [...element.querySelectorAll<HTMLButtonElement>('[role=radio]')]
      .find((chip) => chip.textContent?.trim() === label)
      ?.click();
    await fixture.whenStable();
  };

  it('shows the card of the list for the bean brewed last, in standard', async () => {
    entries.set([GUJI, KIAMBU]);
    usage.set(
      new Map([
        ['kiambu', { brews: 2, grams: 30, lastBrewAt: 500 }],
        ['guji', { brews: 1, grams: 15, lastBrewAt: 100 }],
      ]),
    );
    settings.set(settingsWith(['roaster', 'country', 'weight', 'rating']));
    await render();

    expect(words(element.querySelector('h2'))).toBe(de.FIELDS_CARD_QUESTION);
    expect(element.querySelector('.sample')).toBeNull();
    expect(card()?.querySelector('.bq-sample-card')).toBeNull();
    expect(words(card())).toContain('Kiambu AA');
    expect(words(card())).toContain('The Barn');
    expect(words(card())).toContain('Kenia');
    // The card draws the rest of the bag itself: 220 of 250 g; only to
    // look at, the heart of a favourite shows but takes no tap.
    expect(
      [...card().querySelectorAll<HTMLElement>('app-bean-rest .bars b')].map(
        (bar) => bar.style.getPropertyValue('--fill'),
      ),
    ).toEqual(['1', '1', '1', '0.52']);
    expect(card()?.querySelector('app-card-favourite-mark')).not.toBeNull();
    expect(card()?.querySelector('button.heart')).toBeNull();
    expect(words(card())).not.toContain(de.BEAN_DATA_COST);
  });

  it('follows the level chosen with the chips, compact without the other values', async () => {
    entries.set([KIAMBU]);
    settings.set(
      settingsWith(['roaster', 'rating', 'cost'], {
        compact: ['rating'],
        detailed: ['roast_range'],
      }),
    );
    await render();
    expect(words(card())).toContain(de.BEAN_DATA_COST);

    await choose(de.CARD_LEVEL_COMPACT);
    expect(words(card())).toContain(de.BREW_DATA_RATING);
    expect(words(card())).not.toContain(de.BEAN_DATA_COST);
    expect(words(card())).not.toContain('The Barn');

    await choose(de.CARD_LEVEL_DETAILED);
    expect(words(card())).toContain(de.BEAN_DATA_ROAST_NAME);
  });

  it('follows a change of the stored views at once', async () => {
    entries.set([KIAMBU]);
    settings.set(settingsWith(['rating']));
    await render();
    expect(words(card())).not.toContain(de.BEAN_DATA_COST);

    settings.set(settingsWith(['cost']));
    await fixture.whenStable();
    expect(words(card())).toContain(de.BEAN_DATA_COST);
  });

  it('opens the card without its actions, only to look at', async () => {
    entries.set([KIAMBU]);
    await render();

    card()?.querySelector<HTMLElement>('app-list-row [aria-expanded]')?.click();
    await fixture.whenStable();

    expect(
      card()
        ?.querySelector('app-list-row [aria-expanded]')
        ?.getAttribute('aria-expanded'),
    ).toBe('true');
    expect(card()?.querySelector('app-card-actions')).toBeNull();
  });

  it('shows example values without a bean and says so', async () => {
    settings.set(
      settingsWith(['roaster', 'country', 'weight', 'rating', 'roastingDate']),
    );
    await render();

    expect(words(element.querySelector('.sample'))).toBe(
      de.BEAN_CARD_PREVIEW_SAMPLE,
    );
    expect(card()?.querySelector('app-list-row')?.classList).toContain(
      'bq-sample-card',
    );
    expect(words(card())).toContain(de.BEAN_CARD_PREVIEW_NAME);
    expect(words(card())).toContain(de.BEAN_CARD_PREVIEW_ROASTER);
    expect(words(card())).toContain(de.BEAN_CARD_PREVIEW_COUNTRY);
    expect(words(card())).toContain('12 Tage');
  });

  it('shows a bean stored by an older version, with numbers and gaps', async () => {
    entries.set([
      ingestBean(
        JSON.stringify({
          name: 1234,
          roaster: null,
          weight: '250',
          rating: null,
          cost: '9.5',
          aromatics: 42,
          config: { uuid: 'old', unix_timestamp: 1 },
        }),
      ),
    ]);
    settings.set(
      settingsWith(['roaster', 'weight', 'rating', 'cost', 'aromatics']),
    );
    await render();

    expect(element.querySelector('.sample')).toBeNull();
    expect(words(card())).toContain('1234');
    expect(words(card())).toContain(de.BEAN_DATA_AROMATICS);
  });

  it('shows the example values in the language of the app', async () => {
    await render();
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', {
      BEAN_CARD_PREVIEW_NAME: 'Example bean',
      BEAN_CARD_PREVIEW_ROASTER: 'Example roastery',
    });
    translate.use('en');
    await fixture.whenStable();

    expect(words(card())).toContain('Example bean');
  });
});
