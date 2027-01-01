import {
  Component,
  input,
  provideZonelessChangeDetection,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';

import {
  IonButton,
  IonContent,
  IonHeader,
  IonIcon,
  IonModalToken,
} from '@ionic/angular';

import {
  provideTranslateService,
  TranslatePipe,
  TranslateService,
} from '@ngx-translate/core';

import en from '../../../../assets/i18n/en.json';
import { HeaderComponent } from '../../../../components/header/header.component';
import { BarTitleComponent } from '../../../../components/list-head/bar-title.component';
import { ListHeadComponent } from '../../../../components/list-head/list-head.component';
import { EmptyStateComponent } from '../../../../components/ui/empty-state/empty-state.component';
import { FilterStripComponent } from '../../../../components/ui/filter-strip/filter-strip.component';
import { TypeGridComponent } from '../../../../components/ui/type-grid/type-grid.component';
import { SearchbarNameDirective } from '../../../../directive/searchbar-name.directive';
import { PREPARATION_TYPES } from '../../../../enums/preparations/preparationTypes';
import { environment } from '../../../../environments/environment';
import { HITS_ANNOUNCE_DELAY_MS } from '../../../../services/a11y/announce-hits';
import { Announcer } from '../../../../services/a11y/announcer.service';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { PreparationAddComponent } from '../preparation-add.component';

@Component({ selector: 'app-preparation-form', template: '' })
class FormStub {
  public readonly type = input<string>();
  public readonly hideToastMessage = input(false);
}

describe('PreparationAddComponent', () => {
  let dismiss: jasmine.Spy;
  let trackEvent: jasmine.Spy;

  beforeEach(() => {
    dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    trackEvent = jasmine.createSpy('trackEvent');
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        { provide: IonModalToken, useValue: { dismiss } },
        { provide: UIAnalytics, useValue: { trackEvent } },
      ],
    });
    // The form is imported by forwardRef, so the imports are set anew.
    TestBed.overrideComponent(PreparationAddComponent, {
      set: {
        imports: [
          TranslatePipe,
          BarTitleComponent,
          EmptyStateComponent,
          FilterStripComponent,
          ListHeadComponent,
          TypeGridComponent,
          FormStub,
          HeaderComponent,
          IonButton,
          IonContent,
          IonHeader,
          IonIcon,
        ],
      },
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.use('en');
  });

  afterEach(() =>
    document.querySelectorAll('app-preparation-add').forEach((e) => e.remove()),
  );

  async function render(props: Record<string, unknown> = {}) {
    const fixture = TestBed.createComponent(PreparationAddComponent);
    for (const [key, value] of Object.entries(props)) {
      fixture.componentRef.setInput(key, value);
    }
    await fixture.whenStable();
    return fixture;
  }

  const element = (fixture: { nativeElement: unknown }) =>
    fixture.nativeElement as HTMLElement;
  const tile = (fixture: { nativeElement: unknown }, name: string) =>
    element(fixture).querySelector<HTMLButtonElement>(
      `.tile[aria-label^="${name}"]`,
    );
  const tiles = (fixture: { nativeElement: unknown }) =>
    [...element(fixture).querySelectorAll('.tile')].map((t) =>
      t.getAttribute('aria-label'),
    );
  const chips = (fixture: { nativeElement: unknown }) => [
    ...element(fixture).querySelectorAll<HTMLButtonElement>('[role="radio"]'),
  ];
  const words = (fixture: { nativeElement: unknown }) =>
    chips(fixture).map((chip) => chip.textContent.trim().replace(/\s+/g, ' '));
  const counts = (fixture: { nativeElement: unknown }) =>
    words(fixture).map((text) => Number(/\d+$/.exec(text)?.[0]));
  /** How many tiles each group shows, 0 for one that is not there. */
  const shownIn = (fixture: { nativeElement: unknown }) =>
    [
      en.PREPARATION_STYLE_POUR_OVER,
      en.PREPARATION_STYLE_FULL_IMMERSION,
      en.PREPARATION_STYLE_ESPRESSO,
      en.PREPARATION_STYLE_PERCOLATION,
    ].map(
      (name) =>
        element(fixture).querySelectorAll(
          `[role="group"][aria-label="${name}"] .tile`,
        ).length,
    );

  async function search(
    fixture: { nativeElement: unknown; whenStable(): Promise<unknown> },
    value: string,
  ): Promise<void> {
    element(fixture)
      .querySelector('ion-searchbar')
      ?.dispatchEvent(new CustomEvent('ionInput', { detail: { value } }));
    await fixture.whenStable();
  }

  it('is "Choose type" with the types in their groups, machines named with how they are reached', async () => {
    const fixture = await render();
    const titles = [...element(fixture).querySelectorAll('h2 .label')].map(
      (h) => h.textContent?.trim(),
    );

    expect(element(fixture).querySelector('h1')?.textContent?.trim()).toBe(
      en.PREPARATION_TYPE_CHOOSE,
    );
    expect(titles).toEqual([
      en.PREPARATION_STYLE_POUR_OVER,
      en.PREPARATION_STYLE_FULL_IMMERSION,
      en.PREPARATION_STYLE_ESPRESSO,
      en.PREPARATION_STYLE_PERCOLATION,
    ]);
    expect(tile(fixture, 'Xenia')?.getAttribute('aria-label')).toBe(
      'Xenia, Machine, Wi-Fi',
    );
    expect(tile(fixture, 'V60')?.hasAttribute('aria-pressed')).toBeFalse();
    // A machine with a photo shows it, not the portafilter.
    expect(
      tile(fixture, 'Xenia')
        ?.querySelector('.picture img')
        ?.getAttribute('src'),
    ).toBe('assets/custom-ion-icons/beanconqueror-preparation-xenia.svg');
    fixture.componentInstance.ionViewWillEnter();
    expect(trackEvent).toHaveBeenCalledOnceWith('PREPARATION', 'ADD');
  });

  it('keeps the types whose name a word starts with the search', async () => {
    const fixture = await render();
    await search(fixture, 'press');

    expect(tiles(fixture)).toEqual(
      jasmine.arrayWithExactContents(['French Press', 'Delter Press']),
    );
  });

  it('counts in the strip what each group shows, also while searching', async () => {
    const fixture = await render();
    const all = shownIn(fixture);
    const features = environment.FEATURES_ACTIVE;
    const espresso =
      10 +
      Number(features.SANREMO_YOU === true) +
      Number(features.MOVE2 === true);
    expect(all).toEqual([21, 7, espresso, 8]);
    expect(counts(fixture)).toEqual([36 + espresso, ...all]);
    expect(words(fixture)[1]).toBe(`${en.PREPARATION_STYLE_POUR_OVER} 21`);

    await search(fixture, 'dripper');
    const found = shownIn(fixture);
    expect(found[0]).toBeGreaterThan(0);
    expect(found[2]).toBe(0);
    expect(counts(fixture)).toEqual([
      found.reduce((sum, count) => sum + count, 0),
      ...found,
    ]);
  });

  it('finds all types of a group by its name', async () => {
    const fixture = await render();
    await search(fixture, 'immersion');
    expect(shownIn(fixture)).toEqual([0, 7, 0, 0]);
  });

  it('shows one group by the strip, together with the search', async () => {
    const fixture = await render();
    chips(fixture)[2].click();
    await fixture.whenStable();
    expect(shownIn(fixture)).toEqual([0, 7, 0, 0]);
    // The strip still tells what the others hold.
    expect(counts(fixture)[1]).toBe(21);

    await search(fixture, 'press');
    expect(tiles(fixture)).toEqual(['French Press']);
    expect(counts(fixture)).toEqual([2, 1, 1, 0, 0]);
  });

  it('offers all groups where only another one has a hit, and goes on to its first', async () => {
    const fixture = await render();
    document.body.append(element(fixture));
    chips(fixture)[3].click();
    await search(fixture, 'chemex');
    const empty = element(fixture).querySelector('app-empty-state');
    expect(empty.querySelector('p').textContent).toBe(
      'No type matches “chemex” in Espresso.',
    );
    expect(element(fixture).querySelector('app-type-grid')).toBeNull();

    const on = empty.querySelector('button');
    expect(on.textContent.trim()).toBe(en.PREPARATION_TYPE_SEARCH_ALL);
    on.click();
    await fixture.whenStable();
    expect(tiles(fixture)).toEqual(['Chemex']);
    expect(chips(fixture)[0].getAttribute('aria-checked')).toBe('true');
    await expectAsync(
      new Promise((done) =>
        requestAnimationFrame(() => done(document.activeElement)),
      ),
    ).toBeResolvedTo(tile(fixture, 'Chemex'));
  });

  it('offers to reset a search that finds nothing at all', async () => {
    const fixture = await render();
    await search(fixture, 'kemex');
    const empty = element(fixture).querySelector('app-empty-state');
    expect(empty.querySelector('p').textContent).toBe(
      'No type matches “kemex”.',
    );
    const reset = empty.querySelector('button');
    expect(reset.textContent.trim()).toBe(en.LIST_SEARCH_RESET);
    reset.click();
    await fixture.whenStable();
    expect(shownIn(fixture)[0]).toBe(21);
  });

  it('opens the form of a new method of the tapped type in the same dialog', async () => {
    const fixture = await render({ hide_toast_message: true });

    tile(fixture, 'Chemex')?.click();
    await fixture.whenStable();

    const form = element(fixture).querySelector('app-preparation-form');
    expect(form).not.toBeNull();
    expect(element(fixture).querySelector('app-type-grid')).toBeNull();
    expect(dismiss).not.toHaveBeenCalled();
  });

  it('leaves the count of hits unsaid once a type is chosen', async () => {
    const announce = spyOn(TestBed.inject(Announcer), 'announce');
    const fixture = await render();
    const pause = () =>
      new Promise((done) => setTimeout(done, HITS_ANNOUNCE_DELAY_MS + 50));
    await search(fixture, 'press');
    await pause();
    expect(announce).toHaveBeenCalledTimes(1);

    await search(fixture, 'v60');
    tile(fixture, 'V60').click();
    await fixture.whenStable();
    await pause();
    expect(announce).toHaveBeenCalledTimes(1);
  });

  it('as "Change type" names the method, presses its type and closes with the tapped one', async () => {
    const fixture = await render({
      current: PREPARATION_TYPES.V60,
      methodName: 'V60 02',
    });

    expect(element(fixture).querySelector('.intro')?.textContent).toContain(
      'V60 02',
    );
    expect(tile(fixture, 'V60')?.getAttribute('aria-pressed')).toBe('true');
    tile(fixture, 'Chemex')?.click();

    expect(dismiss).toHaveBeenCalledOnceWith(
      PREPARATION_TYPES.CHEMEX,
      'choose',
    );
    fixture.componentInstance.ionViewWillEnter();
    expect(trackEvent).not.toHaveBeenCalled();
  });

  it('names a method without a name by its type while changing it', async () => {
    const fixture = await render({
      current: PREPARATION_TYPES.V60,
      methodName: ' ',
    });
    expect(element(fixture).querySelector('.intro')?.textContent).toContain(
      'field names of V60.',
    );
  });

  it('closes without a type', async () => {
    const fixture = await render();

    element(fixture)
      .querySelector<HTMLElement>('ion-buttons ion-button')
      ?.click();

    expect(dismiss).toHaveBeenCalledOnceWith(undefined, 'closed');
  });

  it('names its search after what it searches, not "search text"', async () => {
    const fixture = await render();
    const search = fixture.debugElement.query(
      By.directive(SearchbarNameDirective),
    );

    expect(search?.injector.get(SearchbarNameDirective).searchName()).toBe(
      'Search types',
    );
  });
});
