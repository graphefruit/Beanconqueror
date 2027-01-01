import { CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { BrewFlow } from '../../../../classes/brew/brewFlow';
import { GraphDisplayCardComponent } from '../../../../components/graph-display-card/graph-display-card.component';
import { ShotImport } from '../../../../stores/brews/shot-import-rules';
import { hardwareBack } from '../../../../test-utils/hardware-back';
import { BrewImportSheetComponent } from '../brew-import-sheet.component';
import { ShotEntry, ShotLoader, ShotPage } from '../shot-loaders';

/**
 * Noon of the day a test runs, in seconds: asked for when needed, as a full run
 * can go on over midnight.
 */
const noon = (): number => new Date().setHours(12, 0, 0, 0) / 1000;

function shot(id: number, extra: Partial<ShotImport> = {}): ShotImport {
  return {
    source: 'GAGGIMATE',
    id,
    timestamp: noon() - id,
    profile: `Profile ${id}`,
    flow: new BrewFlow(),
    ms: 31_000,
    beverageQuantity: 36.2,
    ...extra,
  };
}

function entry(_shot: ShotImport): ShotEntry {
  return {
    id: _shot.id,
    timestamp: _shot.timestamp,
    profile: _shot.profile,
    ms: _shot.ms,
    weight: _shot.beverageQuantity,
    load: () => Promise.resolve(_shot),
  };
}

describe('BrewImportSheetComponent', () => {
  let fixture: ComponentFixture<BrewImportSheetComponent>;
  let list: jasmine.Spy;
  let dismiss: jasmine.Spy;
  let back: ReturnType<typeof hardwareBack>;

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function text(): string {
    return element().textContent.replace(/\s+/g, ' ');
  }

  function buttons(selector: string): HTMLElement[] {
    return [...element().querySelectorAll<HTMLElement>(selector)];
  }

  async function settle(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  function loader(page: Promise<ShotPage>): ShotLoader {
    list = jasmine.createSpy('list').and.returnValue(page);
    return {
      source: 'GAGGIMATE',
      machine: 'GaggiMate',
      unreachableKey: 'UNREACHABLE',
      list,
    };
  }

  async function open(
    page: Promise<ShotPage>,
    inputs: Record<string, unknown> = {},
  ): Promise<void> {
    back = hardwareBack();
    fixture = TestBed.createComponent(BrewImportSheetComponent);
    fixture.componentRef.setInput('loader', loader(page));
    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, value);
    }
    // The sheet closes the modal it sits in.
    const modal = document.createElement('ion-modal');
    dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    (modal as unknown as { dismiss: jasmine.Spy }).dismiss = dismiss;
    modal.appendChild(element());
    await settle();
  }

  async function chooseRow(index: number): Promise<void> {
    buttons('ion-item')[index].click();
    await settle();
  }

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [BrewImportSheetComponent],
      providers: [provideTranslateService()],
    });
    // The graph draws with the services of the app; its place is enough here.
    TestBed.overrideComponent(BrewImportSheetComponent, {
      remove: { imports: [GraphDisplayCardComponent] },
      add: { schemas: [CUSTOM_ELEMENTS_SCHEMA] },
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', {
      CANCEL: 'Cancel',
      CLOSE: 'Close',
      TODAY: 'Today',
      YESTERDAY: 'Yesterday',
      UNREACHABLE: 'GaggiMate is not reachable',
      BREW_DATA_BEAN_TYPE: 'Bean',
      BREW_DATA_GRIND_SIZE: 'Grind size',
      BREW_DATA_TIME: 'Time',
      SHOT_IMPORT: {
        TITLE: 'Import brew',
        TAKEN_OVER: 'Taken over',
        LOADING: 'Loading brews',
        LOADING_COUNT: 'Loaded brew {{current}} of {{total}}',
        EMPTY: 'No brews available',
        RETRY: 'Try again',
        LOAD_MORE: 'Load older brews',
        IMPORTED_BEFORE: 'Previously imported brew',
        TAKE_OVER: 'Take over',
        IMPORT_ANYWAY: 'Import anyway',
        BEAN_MISSING: 'Bean “{{bean}}” is missing',
        BEAN_STAYS: '{{bean}} stays',
        BEAN_NONE_STAYS: 'The brew stays without a bean',
        BEAN_ADD: 'Add',
        WITHOUT_BEAN: 'Continue without bean',
        BEAN_ADDED: 'is added as a new bean',
        INSTEAD: 'instead of {{value}}',
        BACK: 'Back to the list',
      },
    });
    translate.use('en');
  });

  it('leads from a shot back to the list with Android back', async () => {
    await open(
      Promise.resolve({
        entries: [entry(shot(1)), entry(shot(2))],
      } as ShotPage),
    );
    document.body.append(element());
    try {
      expect(back.press()).toBe('passed on');
      await chooseRow(0);
      expect(element().querySelector('h1').textContent).toBe('Taken over');
      expect(back.press()).toBe('taken');
      await settle();
      expect(element().querySelector('h1').textContent).toBe('Import brew');
      expect(dismiss).not.toHaveBeenCalled();
    } finally {
      element().remove();
    }
  });

  it('says how far the list is loaded and shows what came on "Cancel"', async () => {
    let finish: (page: ShotPage) => void;
    await open(new Promise<ShotPage>((resolve) => (finish = resolve)));
    const [progress, cancelled] = list.calls.mostRecent().args as [
      (current: number, total: number) => void,
      () => boolean,
    ];
    const bar = () => element().querySelector<HTMLElement>('app-rest-bar');
    expect(text()).toContain('Loading brews');
    expect(bar()?.classList).toContain('waiting');

    progress(3, 12);
    await settle();
    expect(text()).toContain('Loaded brew 3 of 12');
    expect(
      element().querySelector('[role="status"] app-busy-mark'),
    ).not.toBeNull();
    expect(bar()?.classList).not.toContain('waiting');
    expect(bar()?.style.getPropertyValue('--bq-rest')).toBe('0.25');

    buttons('ion-button')
      .find((b) => b.textContent.trim() === 'Cancel')
      .click();
    expect(cancelled()).toBeTrue();
    finish({ entries: [entry(shot(1))] });
    await settle();
    expect(text()).toContain('Profile 1');
  });

  it('lists the shots by day with their length, weight and earlier imports', async () => {
    await open(Promise.resolve({ entries: [entry(shot(1)), entry(shot(2))] }), {
      importedBefore: (e: { id: number }) => e.id === 2,
    });

    expect(element().querySelector('h2.day').textContent).toContain('Today · ');
    const rows = buttons('ion-item').map((row) =>
      row.textContent.replace(/\s+/g, ' ').trim(),
    );
    expect(rows.length).toBe(2);
    expect(rows[0]).toContain('Profile 1');
    expect(rows[0]).toContain('0:31 · 36.2 g');
    expect(rows[0]).not.toContain('Previously imported brew');
    expect(rows[1]).toContain('Previously imported brew');
  });

  it('lists the shots in zh_TW, which Intl only takes as zh-TW', async () => {
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('zh_TW', { TODAY: '今天' });
    translate.use('zh_TW');
    await open(Promise.resolve({ entries: [entry(shot(1))] }));

    expect(element().querySelector('h2.day').textContent).toContain('今天 · ');
    expect(text()).toContain('36.2 g');
  });

  it('says that the machine cannot be reached and tries again', async () => {
    await open(Promise.reject(new Error('offline')));
    expect(text()).toContain('GaggiMate is not reachable');

    list.and.resolveTo({ entries: [] });
    buttons('ion-button')
      .find((b) => b.textContent.trim() === 'Try again')
      .click();
    await settle();
    expect(list).toHaveBeenCalledTimes(2);
    expect(text()).toContain('No brews available');
  });

  it('loads older shots of a machine that lists in pages', async () => {
    const older = jasmine
      .createSpy('more')
      .and.resolveTo({ entries: [entry(shot(9))] });
    await open(Promise.resolve({ entries: [entry(shot(1))], more: older }));

    buttons('ion-button')
      .find((b) => b.textContent.trim() === 'Load older brews')
      .click();
    await settle();

    expect(older).toHaveBeenCalled();
    expect(buttons('ion-item').length).toBe(2);
  });

  it('shows a ring in the button while older shots load, and asks once', async () => {
    let arrive: (page: ShotPage) => void = () => undefined;
    const older = jasmine
      .createSpy('more')
      .and.returnValue(new Promise((resolve) => (arrive = resolve)));
    await open(Promise.resolve({ entries: [entry(shot(1))], more: older }));
    // Ionic draws its buttons once they are in the page.
    document.body.append(element());
    await new Promise((resolve) =>
      requestAnimationFrame(() => setTimeout(resolve)),
    );
    const key = () =>
      buttons('ion-button').find(
        (b) => b.textContent.trim() === 'Load older brews',
      );
    expect(key().querySelector('ion-spinner')).toBeNull();

    key().click();
    await settle();
    expect(key().querySelector('ion-spinner')).not.toBeNull();
    expect(key().getAttribute('aria-busy')).toBe('true');
    const unavailable = () =>
      key().shadowRoot.querySelector('button').getAttribute('aria-disabled');
    expect(unavailable()).toBe('true');
    // It keeps the focus, so it is not switched off.
    expect((key() as HTMLIonButtonElement).disabled).toBeFalsy();
    key().click();
    expect(older).toHaveBeenCalledTimes(1);

    arrive({ entries: [entry(shot(9))], more: older });
    await settle();
    expect(key().querySelector('ion-spinner')).toBeNull();
    expect(key().hasAttribute('aria-busy')).toBeFalse();
    expect(unavailable()).toBeNull();
    element().remove();
  });

  it('shows that a single shot loads', async () => {
    await open(
      Promise.resolve({
        entries: [
          { ...entry(shot(1)), load: () => new Promise(() => undefined) },
        ],
      }),
    );
    await chooseRow(0);

    const status = element().querySelector('[role="status"]');
    expect(status.textContent).toContain('Loading brews');
    expect(status.querySelector('app-busy-mark')).not.toBeNull();
  });

  it('shows what the brew takes over and takes it over', async () => {
    const chosen = shot(1, { grindSize: '14.5' });
    await open(Promise.resolve({ entries: [entry(chosen)] }), {
      brew: { grind_size: '15' },
    });

    await chooseRow(0);

    expect(text()).toContain('Taken over');
    expect(text()).toContain('Grind size');
    expect(text()).toContain('instead of 15');
    const take = buttons('ion-footer button')[0];
    expect(take.textContent.trim()).toBe('Take over');
    take.click();
    expect(dismiss).toHaveBeenCalledWith({ shot: chosen }, 'choose');
  });

  it('waits at its foot, as round as the keys of every sheet, until the shot is loaded', async () => {
    let load: (loaded: ShotImport) => void = () => undefined;
    const chosen = shot(1);
    await open(
      Promise.resolve({
        entries: [
          {
            ...entry(chosen),
            load: () => new Promise((resolve) => (load = resolve)),
          },
        ],
      }),
    );
    await chooseRow(0);
    const take = () => buttons('ion-footer app-sheet-keys button')[0];

    expect(take()?.getAttribute('aria-disabled')).toBe('true');
    take().click();
    expect(dismiss).not.toHaveBeenCalled();

    load(chosen);
    await settle();
    expect(take().getAttribute('aria-disabled')).toBeNull();
    take().click();
    expect(dismiss).toHaveBeenCalledWith({ shot: chosen }, 'choose');
  });

  it('has its key as wide while more lies below it', async () => {
    await open(Promise.resolve({ entries: [entry(shot(1))] }));
    element().style.setProperty('--bq-gutter', '16px');
    document.body.append(element());
    await chooseRow(0);
    const keys = element().querySelector('app-sheet-keys');

    keys.classList.add('more');

    expect(getComputedStyle(keys).margin).toBe('0px');
    element().remove();
  });

  it('asks again for a shot imported before', async () => {
    await open(Promise.resolve({ entries: [entry(shot(1))] }), {
      importedBefore: () => true,
    });

    await chooseRow(0);

    expect(text()).toContain('Previously imported brew');
    expect(buttons('ion-footer button')[0].textContent.trim()).toBe(
      'Import anyway',
    );
  });

  it('takes the open bean the machine names', async () => {
    await open(
      Promise.resolve({ entries: [entry(shot(1, { beanName: 'kenya' }))] }),
      {
        beans: [{ uuid: 'K', name: 'Kenya' }],
        currentBean: 'Daterra',
      },
    );

    await chooseRow(0);
    expect(text()).toContain('instead of Daterra');
    buttons('ion-footer button')[0].click();

    expect(dismiss.calls.mostRecent().args[0].bean).toEqual({ uuid: 'K' });
  });

  it('adds a missing bean only when "Add" was chosen', async () => {
    await open(
      Promise.resolve({ entries: [entry(shot(1, { beanName: 'Kenya' }))] }),
      { currentBean: 'Daterra' },
    );
    await chooseRow(0);
    expect(text()).toContain('Bean “Kenya” is missing');
    expect(text()).toContain('Daterra stays');
    const [without, add] = buttons('.choice ion-button');
    expect(without.getAttribute('aria-pressed')).toBe('true');

    add.click();
    await settle();
    expect(add.getAttribute('aria-pressed')).toBe('true');
    expect(text()).toContain('Kenya is added as a new bean');
    buttons('ion-footer button')[0].click();

    expect(dismiss.calls.mostRecent().args[0].bean).toEqual({ add: 'Kenya' });
  });

  it('leaves the bean alone with several beans or without asking', async () => {
    await open(
      Promise.resolve({ entries: [entry(shot(1, { beanName: 'Kenya' }))] }),
      { askBeanAdd: false },
    );
    await chooseRow(0);

    expect(text()).not.toContain('is missing');
    buttons('ion-footer button')[0].click();
    expect(dismiss.calls.mostRecent().args[0].bean).toBeUndefined();
  });

  it('goes back to the list and closes without a shot', async () => {
    await open(Promise.resolve({ entries: [entry(shot(1))] }));
    await chooseRow(0);

    buttons('app-sheet-head .back')[0].click();
    await settle();
    expect(text()).toContain('Import brew');
    expect(element().querySelector('ion-footer')).toBeNull();

    buttons('app-sheet-head .close:not(.back)')[0].click();
    expect(dismiss).toHaveBeenCalledWith(undefined, 'cancel');
  });

  it('offers to try again when a shot cannot be loaded', async () => {
    const load = jasmine
      .createSpy('load')
      .and.returnValues(
        Promise.reject(new Error('offline')),
        Promise.resolve(shot(1)),
      );
    await open(Promise.resolve({ entries: [{ ...entry(shot(1)), load }] }));

    await chooseRow(0);
    expect(text()).toContain('GaggiMate is not reachable');
    buttons('ion-button')
      .find((b) => b.textContent.trim() === 'Try again')
      .click();
    await settle();

    expect(load).toHaveBeenCalledTimes(2);
    expect(text()).toContain('Taken over');
  });
});
