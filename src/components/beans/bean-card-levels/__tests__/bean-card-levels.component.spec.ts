import {
  Component,
  provideZonelessChangeDetection,
  signal,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import de from '../../../../assets/i18n/de.json';
import { BeanListViewParameter } from '../../../../classes/parameter/beanListViewParameter';
import { Settings } from '../../../../classes/settings/settings';
import { ICardView } from '../../../../interfaces/parameter/iCardView';
import { Announcer } from '../../../../services/a11y/announcer.service';
import { TabletLayoutService } from '../../../../services/tabletLayout/tablet-layout.service';
import { UIAlert } from '../../../../services/uiAlert';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIToast } from '../../../../services/uiToast';
import {
  BEAN_CARD_KEYS,
  BeanCardKey,
} from '../../../../stores/beans/bean-field-rows-rules';
import { SettingsCommands } from '../../../../stores/settings/settings-commands';
import { withPatch } from '../../../../stores/settings/settings-rules';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { provideSettingsEditor } from '../../../parameter/custom-parameter-editor';
import { CardLevelSheetComponent } from '../../../ui/card-level-sheet/card-level-sheet.component';
import { BeanCardLevelsComponent } from '../bean-card-levels.component';

/** The six values of the card as delivered since the redesign, the age in compact. */
const SIX: readonly BeanCardKey[] = [
  'roaster',
  'country',
  'weight',
  'rating',
  'roastingDate',
  'roast',
];

/** Writes `patch` into `target` in place, as the store writes its draft. */
function mergeInPlace(target: object, patch: object): void {
  const into = target as Record<string, unknown>;
  for (const [key, value] of Object.entries(patch)) {
    const now = into[key];
    if (
      value !== null &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      now !== null &&
      typeof now === 'object'
    ) {
      mergeInPlace(now, value as object);
    } else {
      into[key] = value;
    }
  }
}

@Component({
  imports: [BeanCardLevelsComponent],
  providers: [provideSettingsEditor()],
  template: `<app-bean-card-levels />`,
})
class HostComponent {}

describe('BeanCardLevelsComponent', () => {
  let change: jasmine.Spy;
  /** The patches stored, each worked out from the settings stored then. */
  let written: object[];
  let showUndoToast: jasmine.Spy;
  let announceUndone: jasmine.Spy;
  let announce: jasmine.Spy;
  let create: jasmine.Spy;
  let settings: ReturnType<typeof signal<Settings>>;

  /**
   * As the settings store: the patch is worked out from a draft, which it
   * then changes in place.
   */
  function fake(
    change: object | ((now: Settings) => object),
  ): Promise<boolean> {
    const draft = JSON.parse(JSON.stringify(settings())) as Settings;
    const patch = typeof change === 'function' ? change(draft) : change;
    written.push(patch);
    mergeInPlace(draft, patch);
    settings.set(draft);
    return Promise.resolve(true);
  }

  function onCard(
    keys: readonly BeanCardKey[],
    view?: ICardView<BeanCardKey>,
  ): Settings {
    const card = new BeanListViewParameter();
    for (const key of BEAN_CARD_KEYS) {
      card[key] = keys.includes(key);
    }
    const next = new Settings();
    next.bean_visible_list_view_parameters = card;
    next.bean_card_view = view;
    return next;
  }

  beforeEach(() => {
    settings = signal(onCard(SIX));
    written = [];
    change = jasmine.createSpy('change').and.callFake(fake);
    showUndoToast = jasmine.createSpy('showUndoToast').and.resolveTo(false);
    announceUndone = jasmine.createSpy('announceUndone');
    announce = jasmine.createSpy('announce');
    create = jasmine.createSpy('create').and.resolveTo({
      present: () => Promise.resolve(),
      onWillDismiss: () => Promise.resolve({}),
    });
    TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        { provide: ModalController, useValue: { create } },
        { provide: SettingsStore, useValue: { settings } },
        { provide: SettingsCommands, useValue: { change } },
        {
          provide: UIAlert,
          useValue: { showMessage: () => Promise.resolve() },
        },
        { provide: UIAnalytics, useValue: { trackEvent: () => undefined } },
        {
          provide: UIToast,
          useValue: {
            showUndoToast,
            showInfoToast: () => Promise.resolve(),
            announceUndone,
          },
        },
        { provide: Announcer, useValue: { announce } },
        {
          provide: TabletLayoutService,
          useValue: { split: signal(false), tablet: signal(false) },
        },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', de);
    translate.use('de');
  });

  async function render(): Promise<{
    fixture: ComponentFixture<HostComponent>;
    levels: BeanCardLevelsComponent;
    element: HTMLElement;
  }> {
    const fixture = TestBed.createComponent(HostComponent);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const levels = fixture.debugElement.children[0]
      .componentInstance as BeanCardLevelsComponent;
    return { fixture, levels, element };
  }

  const words = (node: Element | null | undefined) =>
    node?.textContent?.replace(/\s+/g, ' ').trim();
  /** Each heading as shown: the view and its count. */
  const heads = (element: HTMLElement) =>
    [...element.querySelectorAll('h2')].map((head) =>
      [...head.children].map(words).join(' '),
    );
  const row = (element: HTMLElement, key: string) =>
    element.querySelector<HTMLElement>(`#bean-card-level-${key}`);
  /** The name of a row and the line below it. */
  const shown = (element: HTMLElement, key: string) =>
    [...(row(element, key)?.querySelectorAll('.name, .hint') ?? [])]
      .map(words)
      .join(' ');

  it('shows the views with their counts, compact headed by the name', async () => {
    const { element } = await render();

    expect(heads(element)).toEqual([
      'Kompakt 2 von 2 · voll',
      // Its own four rows; compact has its own two beside the six.
      'Standard 4 von 6',
      jasmine.stringMatching(/^Ausführlich \d+ Werte$/),
      jasmine.stringMatching(/^Nicht auf der Karte \d+ Werte?$/),
    ]);
    expect(words(element.querySelector('section .note'))).toBe(
      de.BEAN_CARD_LEVELS_COMPACT_NOTE,
    );
    expect(element.querySelectorAll('button.down').length).toBe(4);
  });

  it('marks the values with a fixed place, without a handle', async () => {
    const { element } = await render();

    expect(shown(element, 'roaster')).toBe(
      `${de.BEAN_DATA_ROASTER} ${de.BEAN_CARD_LEVELS_FIXED_SUBLINE}`,
    );
    expect(shown(element, 'country')).toBe(
      `${de.BEAN_DATA_COUNTRY} ${de.BEAN_CARD_LEVELS_FIXED_SUBLINE}`,
    );
    expect(shown(element, 'weight')).toBe(
      `${de.BEAN_SORT_WEIGHT_REMAINING} ${de.BEAN_CARD_LEVELS_FIXED_BAR}`,
    );
    for (const key of [
      'roaster',
      'country',
      'weight',
      'rating',
      'roastingDate',
    ]) {
      expect(row(element, key)?.querySelector('ion-reorder'))
        .withContext(key)
        .toBeNull();
    }
    expect(shown(element, 'rating')).toBe(
      `${de.BREW_DATA_RATING} ${de.BEAN_CARD_LEVELS_FIXED}`,
    );
    expect(shown(element, 'roast')).toBe(de.BEAN_DATA_ROAST_NAME_TYPE);
    expect(row(element, 'roast')?.querySelector('ion-reorder')).not.toBeNull();
    // The name of a row says its place and its view.
    expect(
      row(element, 'weight')
        ?.querySelector('.open')
        ?.getAttribute('aria-label'),
    ).toBe(
      `${de.BEAN_SORT_WEIGHT_REMAINING}, ${de.BEAN_CARD_LEVELS_FIXED_BAR}, ${de.CARD_LEVEL_FROM_COMPACT}. ${de.CARD_LEVEL_CHANGE}`,
    );
  });

  it('writes nothing while it only shows the views', async () => {
    settings.set(
      onCard([...SIX, 'cost', 'aromatics', 'beanMix', 'buyDate', 'bestDate']),
    );
    const { element } = await render();

    expect(heads(element)[1]).toBe('Standard 9 von 6 · voll');
    expect(words(element.querySelector('.over'))).toContain(
      'Hier stehen 9 Werte, Platz ist für 6.',
    );
    expect(change).not.toHaveBeenCalled();
  });

  it('opens the sheet of a value, named as its row, and returns to the row', async () => {
    const { element, levels, fixture } = await render();

    row(element, 'country')?.querySelector<HTMLElement>('.open')?.click();
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();

    expect(create).toHaveBeenCalledOnceWith(
      jasmine.objectContaining({
        component: CardLevelSheetComponent,
        componentProps: { host: levels.actions, key: 'country' },
        htmlAttributes: jasmine.objectContaining({
          'aria-label': de.BEAN_DATA_COUNTRY,
        }),
      }),
    );
    expect(document.activeElement).toBe(
      row(element, 'country').querySelector('.open'),
    );
  });

  it('stores the view a value is given in the sheet and says it', async () => {
    // Without the origin in the form, as stored settings from before have it:
    // detailed then is a view of its own, not the one as delivered.
    const next = onCard(SIX);
    next.bean_manage_parameters.bean_information = false;
    settings.set(next);
    const { levels, element, fixture } = await render();

    await levels.actions.choose('country', 'detailed');
    await fixture.whenStable();

    expect(written).toEqual([
      {
        bean_visible_list_view_parameters: { country: false },
        bean_card_view: { detailed: jasmine.arrayContaining(['country']) },
      },
    ]);
    expect(announce).toHaveBeenCalledOnceWith(
      `${de.BEAN_DATA_COUNTRY}: ${de.CARD_LEVEL_ONLY_DETAILED}`,
    );
    expect(heads(element)[1]).toBe('Standard 3 von 6');
  });

  it('locks a full view in the sheet, also for a value with a fixed place', async () => {
    settings.set(
      onCard(
        [...SIX, 'cost' as const, 'aromatics' as const].filter(
          (key) => key !== 'country',
        ),
      ),
    );
    const { levels } = await render();

    expect(levels.actions.allowed('country', 'standard')).toBeTrue();
    await levels.actions.choose('country', 'standard');
    // Standard holds six of its own now.
    // Compact as delivered is full: the rest and the age.
    expect(levels.actions.allowed('roast', 'compact')).toBeFalse();
    expect(levels.actions.allowed('rating', 'compact')).toBeFalse();
    expect(levels.actions.allowed('region', 'standard')).toBeFalse();
  });

  it('moves only the values without a fixed place', async () => {
    settings.set(onCard([...SIX, 'cost']));
    const { levels } = await render();

    await levels.actions.move('rating', 1);
    await levels.actions.move('roast', -1);
    expect(change).not.toHaveBeenCalled();

    await levels.actions.move('cost', -1);
    expect(written).toEqual([
      { bean_card_view: { order: jasmine.any(Array) } },
    ]);
    const order: readonly string[] = settings().bean_card_view?.order ?? [];
    expect(order.indexOf('cost')).toBeLessThan(order.indexOf('roast'));
    expect(order).not.toContain('rating');
  });

  it('moves a dragged value among those of its view', async () => {
    const { fixture, element } = await render();
    const detailed = [
      ...element
        .querySelectorAll<HTMLElement>('section')[2]
        .querySelectorAll('ion-item'),
    ].map((item) => item.id.replace('bean-card-level-', ''));
    expect(detailed.length).toBeGreaterThan(1);
    const group = element
      .querySelectorAll('section')[2]
      .querySelector('ion-reorder-group');
    group.dispatchEvent(
      new CustomEvent('ionReorderEnd', {
        detail: { from: 0, to: 1, complete: () => undefined },
      }),
    );
    await fixture.whenStable();

    const order: readonly string[] = settings().bean_card_view?.order ?? [];
    expect(order.indexOf(detailed[0])).toBeGreaterThan(
      order.indexOf(detailed[1]),
    );
  });

  it('moves all values of a view one down, focuses its heading and offers Undo', async () => {
    showUndoToast.and.resolveTo(true);
    const { element, fixture } = await render();

    element.querySelectorAll<HTMLButtonElement>('button.down')[1].click();
    await fixture.whenStable();

    expect(written[0]).toEqual(
      jasmine.objectContaining({
        bean_visible_list_view_parameters: {
          roaster: false,
          country: false,
          rating: false,
          roast: false,
        },
      }),
    );
    expect(showUndoToast).toHaveBeenCalledOnceWith(
      'CARD_LEVEL_MOVED_OTHER',
      { count: '4', level: de.CARD_LEVEL_DETAILED },
      jasmine.anything(),
    );
    await fixture.whenStable();
    expect(change).toHaveBeenCalledTimes(2);
    expect(settings().bean_visible_list_view_parameters.roaster).toBeTrue();
    expect(heads(element)[1]).toBe('Standard 4 von 6');
    expect(announceUndone).toHaveBeenCalledTimes(1);
    expect(document.activeElement?.id).toBe('bean-card-level-standard');
  });

  it('keeps the views when "Undo" is not chosen', async () => {
    const { element, fixture } = await render();

    element.querySelector<HTMLButtonElement>('button.down').click();
    await fixture.whenStable();

    expect(change).toHaveBeenCalledTimes(1);
    expect(showUndoToast).toHaveBeenCalledOnceWith(
      'CARD_LEVEL_MOVED_OTHER',
      { count: '2', level: de.CARD_LEVEL_STANDARD },
      jasmine.anything(),
    );
    expect(heads(element)[0]).toBe('Kompakt 0 von 2');
    expect(announceUndone).not.toHaveBeenCalled();
  });

  it('shows no toast when storing fails', async () => {
    change.and.resolveTo(false);
    const { element, fixture } = await render();

    element.querySelector<HTMLButtonElement>('button.down').click();
    await fixture.whenStable();

    expect(showUndoToast).not.toHaveBeenCalled();
  });

  it('counts a change that comes to nothing on the stored settings as not stored', async () => {
    const { element, fixture } = await render();
    // Stored meanwhile: compact is empty already.
    change.and.callFake((make: (now: Settings) => object) => {
      written.push(make(onCard(SIX, { compact: [] })));
      return Promise.resolve(true);
    });

    element.querySelector<HTMLButtonElement>('button.down').click();
    await fixture.whenStable();

    expect(written).toEqual([{}]);
    expect(showUndoToast).not.toHaveBeenCalled();
  });

  it('stores the next change after one that could not be stored', async () => {
    const { levels, fixture, element } = await render();
    const later = change.calls.count();
    change.and.resolveTo(false);
    await levels.actions.choose('country', 'detailed');
    expect(announce).not.toHaveBeenCalled();
    expect(settings().bean_visible_list_view_parameters.country).toBeTrue();

    change.and.callFake(fake);
    await levels.actions.choose('roast', 'detailed');
    await fixture.whenStable();

    expect(change.calls.count()).toBe(later + 2);
    expect(settings().bean_visible_list_view_parameters.roast).toBeFalse();
    expect(settings().bean_visible_list_view_parameters.country).toBeTrue();
    expect(announce).toHaveBeenCalledOnceWith(
      `${de.BEAN_DATA_ROAST_NAME_TYPE}: ${de.CARD_LEVEL_ONLY_DETAILED}`,
    );
    expect(heads(element)[1]).toBe('Standard 3 von 6');
  });

  it('writes nothing after a later change elsewhere in the settings', async () => {
    settings.set(onCard([...SIX, 'cost', 'aromatics']));
    const { fixture } = await render();

    const next = withPatch(settings(), { language: 'en' }) as Settings;
    settings.set(next);
    await fixture.whenStable();
    TestBed.inject(TranslateService).use('de');
    await fixture.whenStable();

    expect(change).not.toHaveBeenCalled();
  });

  it('says that a view is empty and greys the values not on the card', async () => {
    settings.set(onCard(['roaster'], { compact: [], detailed: [] }));
    const { element } = await render();

    const sections = element.querySelectorAll('section');
    expect(words(sections[0].querySelector('.empty'))).toBe(
      de.CARD_LEVEL_EMPTY,
    );
    expect(words(sections[2].querySelector('.empty'))).toBe(
      de.CARD_LEVEL_EMPTY,
    );
    const none = [...sections[3].querySelectorAll('ion-item')];
    expect(none.length).toBe(BEAN_CARD_KEYS.length - 1);
    expect(none.every((item) => item.classList.contains('off'))).toBeTrue();
    expect(row(element, 'roaster')?.classList).not.toContain('off');
  });

  it('moves all values off the card into detailed, focuses detailed and offers Undo', async () => {
    let undo: (taken: boolean) => void = () => undefined;
    showUndoToast.and.returnValue(
      new Promise<boolean>((resolve) => (undo = resolve)),
    );
    settings.set(onCard(['roaster'], { compact: [], detailed: [] }));
    const { element, fixture } = await render();

    element
      .querySelector('#bean-card-level-none')
      ?.closest('section')
      ?.querySelector<HTMLButtonElement>('button.down')
      ?.click();
    await fixture.whenStable();

    const moved = BEAN_CARD_KEYS.length - 1;
    expect(settings().bean_card_view?.detailed?.length).toBe(moved);
    expect(showUndoToast).toHaveBeenCalledOnceWith(
      'CARD_LEVEL_MOVED_OTHER',
      { count: String(moved), level: de.CARD_LEVEL_DETAILED },
      jasmine.anything(),
    );
    expect(document.activeElement?.id).toBe('bean-card-level-detailed');

    undo(true);
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));
    expect(settings().bean_card_view?.detailed).toEqual([]);
    expect(document.activeElement?.id).toBe('bean-card-level-none');
  });

  it('takes back with "Undo" only the values it moved', async () => {
    let undo: (taken: boolean) => void = () => undefined;
    showUndoToast.and.returnValue(
      new Promise<boolean>((resolve) => (undo = resolve)),
    );
    settings.set(onCard([...SIX.slice(0, 5)]));
    const { element, fixture, levels } = await render();

    element.querySelectorAll<HTMLButtonElement>('button.down')[1].click();
    await fixture.whenStable();
    expect(settings().bean_visible_list_view_parameters.roaster).toBeFalse();
    // A change in between stays.
    await levels.actions.choose('cost', 'standard');
    undo(true);
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));

    const onCardNow = settings().bean_visible_list_view_parameters;
    expect(onCardNow.roaster).toBeTrue();
    expect(onCardNow.rating).toBeTrue();
    expect(onCardNow.cost).toBeTrue();
  });
});
