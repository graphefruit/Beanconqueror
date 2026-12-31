import { provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';
import { defineCustomElement as defineRadioGroup } from '@ionic/core/components/ion-radio-group.js';
import { defineCustomElement as defineRadio } from '@ionic/core/components/ion-radio.js';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import en from '../../../../assets/i18n/en.json';
import { Mill } from '../../../../classes/mill/mill';
import { Settings } from '../../../../classes/settings/settings';
import { IMill } from '../../../../interfaces/mill/iMill';
import { ISettings } from '../../../../interfaces/settings/iSettings';
import { HITS_ANNOUNCE_DELAY_MS } from '../../../../services/a11y/announce-hits';
import { Announcer } from '../../../../services/a11y/announcer.service';
import { UIMillHelper } from '../../../../services/uiMillHelper';
import {
  BrewUsageStore,
  EquipmentUsage,
} from '../../../../stores/brews/brew-usage.store';
import { DeepReadonly, freezeInDev } from '../../../../stores/core/read-only';
import { MillStore } from '../../../../stores/mills/mill.store';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { useRunningClock } from '../../../../test-utils/fake-clock';
import { runFramesAtOnce } from '../../../../test-utils/frames-at-once';
import { MillModalSelectComponent } from '../mill-modal-select.component';

function mill(name: string, finished = false): DeepReadonly<IMill> {
  const entry = new Mill();
  entry.name = name;
  entry.finished = finished;
  entry.config.uuid = name.toLowerCase();
  return freezeInDev(JSON.parse(JSON.stringify(entry)) as IMill);
}

describe('MillModalSelectComponent', () => {
  useRunningClock();

  const entries = signal<readonly DeepReadonly<IMill>[]>([]);
  const byMill = signal<ReadonlyMap<string, EquipmentUsage>>(new Map());
  const settings = signal<DeepReadonly<ISettings>>(new Settings());
  let dismiss: jasmine.Spy;
  let announce: jasmine.Spy;
  let storedBrews: unknown[];
  let addMill: jasmine.Spy;

  beforeEach(() => {
    runFramesAtOnce();
    // Stored in this order, which is not the order by name.
    entries.set([mill('Zassenhaus'), mill('Hand'), mill('Old', true)]);
    byMill.set(new Map());
    settings.set(new Settings());
    dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    announce = jasmine.createSpy('announce');
    storedBrews = [];
    addMill = jasmine.createSpy('addMill').and.resolveTo();
    TestBed.configureTestingModule({
      imports: [MillModalSelectComponent],
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        { provide: ModalController, useValue: { dismiss } },
        { provide: MillStore, useValue: { entries } },
        {
          provide: BrewUsageStore,
          useValue: { byMill, storedBrewsOf: () => storedBrews },
        },
        { provide: SettingsStore, useValue: { settings } },
        { provide: Announcer, useValue: { announce } },
        { provide: UIMillHelper, useValue: { addMill } },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.use('en');
  });

  async function render(inputs: {
    multiple?: boolean;
    selectedValues?: string[];
    showFinished?: boolean;
    withBurrs?: boolean;
    selectedBurr?: string;
    keepsBurr?: boolean;
    preparationId?: string;
  }) {
    const fixture = TestBed.createComponent(MillModalSelectComponent);
    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, value);
    }
    await fixture.whenStable();
    return fixture;
  }

  const labels = (element: HTMLElement) =>
    [...element.querySelectorAll('.choice-label')].map((label) =>
      label.textContent?.trim(),
    );

  it('lists the current grinders by use, each with one line of kind, scale and brews, following the store', async () => {
    byMill.set(
      new Map([
        [
          'hand',
          {
            brews: 84,
            lastBrew: {
              config: { unix_timestamp: 1772280000 },
              grind_size: '14',
              mill_speed: 0,
            },
          } as unknown as EquipmentUsage,
        ],
      ]),
    );
    const fixture = await render({ selectedValues: ['hand'] });
    const element = fixture.nativeElement as HTMLElement;

    expect(labels(element)).toEqual(['Hand', 'Zassenhaus']);
    const texts = [...element.querySelectorAll('ion-radio p')].map((line) =>
      line.textContent?.replace(/\s+/g, ' ').trim(),
    );
    expect(texts).toEqual([
      `${en.MILL_SCALE_KIND_TEXT} · 84 brews`,
      en.MILL_SCALE_KIND_TEXT,
    ]);
    expect(fixture.componentInstance.radioSelection()).toBe('hand');

    entries.set([mill('Zassenhaus'), mill('Hand'), mill('Comandante')]);
    await fixture.whenStable();
    expect(labels(element)).toEqual(['Hand', 'Comandante', 'Zassenhaus']);
  });

  it('offers a new grinder first and chooses it once it is saved', async () => {
    const fixture = await render({ selectedValues: ['hand'] });
    const element = fixture.nativeElement as HTMLElement;
    const row = element.querySelector<HTMLElement>('ion-item.new');
    expect(row.textContent.trim()).toBe(en.MILL_FORM_NEW);
    addMill.and.callFake(() => {
      entries.update((all) => [...all, mill('Kinu')]);
      return Promise.resolve();
    });

    row.click();
    await fixture.whenStable();

    expect(addMill).toHaveBeenCalledTimes(1);
    expect(dismiss).toHaveBeenCalledOnceWith(
      { selected_values: ['kinu'], selected_text: 'Kinu' },
      undefined,
      'mill-modal-select',
    );
  });

  it('chooses nothing when the new grinder is not saved', async () => {
    const fixture = await render({ selectedValues: ['hand'] });
    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLElement>('ion-item.new')
      .click();
    await fixture.whenStable();

    expect(addMill).toHaveBeenCalledTimes(1);
    expect(dismiss).not.toHaveBeenCalled();
  });

  it('ticks a new grinder among several', async () => {
    const fixture = await render({ multiple: true, selectedValues: ['hand'] });
    addMill.and.callFake(() => {
      entries.update((all) => [...all, mill('Kinu')]);
      return Promise.resolve();
    });
    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLElement>('ion-item.new')
      .click();
    await fixture.whenStable();

    expect(fixture.componentInstance.multipleSelection()).toEqual({
      hand: true,
      kinu: true,
    });
    expect(dismiss).not.toHaveBeenCalled();
  });

  it('offers the grinders last used with the method on top, under titles', async () => {
    storedBrews = [
      { mill: 'zassenhaus', config: { uuid: 'b1', unix_timestamp: 3 } },
    ];
    const fixture = await render({ withBurrs: true, preparationId: 'v60' });
    const element = fixture.nativeElement as HTMLElement;

    expect(labels(element)).toEqual(['Zassenhaus', 'Hand']);
    expect(
      [...element.querySelectorAll('h2')].map((title) =>
        title.textContent?.trim(),
      ),
    ).toEqual(['Last used with this preparation', 'All']);
    expect(element.querySelector('ion-segment')).toBeNull();
  });

  it('chooses one grinder with a tap, never with an arrow key, and has no Choose', async () => {
    const fixture = await render({ selectedValues: ['zassenhaus'] });
    const element = fixture.nativeElement as HTMLElement;
    const group = element.querySelector('ion-radio-group');
    expect(element.querySelector('ion-footer')).toBeNull();

    group.dispatchEvent(
      new CustomEvent('ionChange', {
        detail: { value: 'hand', event: new KeyboardEvent('keydown') },
      }),
    );
    expect(dismiss).not.toHaveBeenCalled();

    group.dispatchEvent(
      new CustomEvent('ionChange', {
        detail: { value: 'hand', event: new MouseEvent('click') },
      }),
    );
    expect(dismiss).toHaveBeenCalledOnceWith(
      { selected_values: ['hand'], selected_text: 'Hand' },
      undefined,
      MillModalSelectComponent.COMPONENT_ID,
    );
  });

  it('chooses the grinder chosen already with a tap on its row, too', async () => {
    const fixture = await render({ selectedValues: ['hand'] });
    const element = fixture.nativeElement as HTMLElement;
    const radios = [...element.querySelectorAll<HTMLElement>('ion-radio')];

    radios[0].click();
    await fixture.whenStable();
    expect(dismiss).toHaveBeenCalledOnceWith(
      { selected_values: ['hand'], selected_text: 'Hand' },
      undefined,
      MillModalSelectComponent.COMPONENT_ID,
    );
  });

  it('chooses the focused row with Enter or Space, though the row holds the focus', async () => {
    for (const key of ['Enter', ' ']) {
      dismiss.calls.reset();
      const fixture = await render({});
      const rows = [
        ...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>(
          'ion-radio-group ion-item',
        ),
      ];

      rows[1].dispatchEvent(
        new KeyboardEvent('keydown', { key, bubbles: true }),
      );
      await fixture.whenStable();

      expect(dismiss).toHaveBeenCalledOnceWith(
        { selected_values: ['zassenhaus'], selected_text: 'Zassenhaus' },
        undefined,
        MillModalSelectComponent.COMPONENT_ID,
      );
    }
  });

  it('searches from 9 grinders on', async () => {
    entries.set(
      Array.from({ length: 9 }, (_, at) => mill(`Niche ${at}`)).concat(
        mill('Comandante'),
      ),
    );
    const fixture = await render({});
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('ion-searchbar')).not.toBeNull();

    fixture.componentInstance.query.set('coman');
    await fixture.whenStable();
    expect(labels(element)).toEqual(['Comandante']);
    expect(element.querySelector('.none')).toBeNull();
    await new Promise((done) => setTimeout(done, HITS_ANNOUNCE_DELAY_MS + 50));
    expect(announce).toHaveBeenCalledWith('1 result');

    fixture.componentInstance.query.set('kinu');
    await fixture.whenStable();
    expect(labels(element)).toEqual([]);
    expect(element.querySelector('.none')?.textContent?.trim()).toBe(
      'No grinder matches “kinu”.',
    );
    await new Promise((done) => setTimeout(done, HITS_ANNOUNCE_DELAY_MS + 50));
    expect(announce).toHaveBeenCalledWith('No grinder matches “kinu”.');
  });

  it('names the search for a screen reader after what it searches', async () => {
    entries.set(Array.from({ length: 9 }, (_, at) => mill(`Niche ${at}`)));
    const fixture = await render({});
    const search = (fixture.nativeElement as HTMLElement).querySelector(
      'ion-searchbar',
    );
    // Where Ionic has not rendered its field into the searchbar, by hand.
    if (!search?.querySelector('input.searchbar-input')) {
      const field = document.createElement('input');
      field.className = 'searchbar-input';
      search?.append(field);
    }
    await fixture.whenStable();

    expect(
      search
        ?.querySelector('input.searchbar-input')
        ?.getAttribute('aria-label'),
    ).toBe(en.MILL_SEARCH);
  });

  it('keeps a row in the tab order when the search hides the chosen one', async () => {
    defineRadioGroup();
    defineRadio();
    entries.set(
      Array.from({ length: 9 }, (_, at) => mill(`Niche ${at}`)).concat(
        mill('Comandante'),
        mill('Commandeur'),
      ),
    );
    const fixture = await render({ selectedValues: ['niche 3'] });
    const element = fixture.nativeElement as HTMLElement;
    const tabbed = async () => {
      await fixture.whenStable();
      const radios = [
        ...element.querySelectorAll<HTMLIonRadioElement>('ion-radio'),
      ];
      // Ionic renders its radios a frame or two later.
      for (let frame = 0; frame < 3; frame++) {
        await new Promise((done) => requestAnimationFrame(done));
      }
      return radios
        .filter((radio) => radio.getAttribute('tabindex') === '0')
        .map((radio) => radio.value as string);
    };
    expect(await tabbed()).toEqual(['niche 3']);

    fixture.componentInstance.query.set('com');
    expect(await tabbed()).toEqual(['comandante']);

    fixture.componentInstance.query.set('comm');
    expect(await tabbed()).toEqual(['commandeur']);
  });

  it('brings the chosen row into sight when the sheet has opened', async () => {
    entries.set(Array.from({ length: 12 }, (_, at) => mill(`Niche ${at}`)));
    const reveal = spyOn(HTMLElement.prototype, 'scrollIntoView');
    const fixture = await render({ selectedValues: ['niche 11'] });
    const element = fixture.nativeElement as HTMLElement;

    fixture.componentInstance.ionViewDidEnter();
    expect(reveal).toHaveBeenCalledTimes(1);
    const shown = reveal.calls.mostRecent().object as HTMLElement;
    expect(shown.querySelector('.choice-label')?.textContent?.trim()).toBe(
      'Niche 11',
    );
    expect(element.querySelectorAll('ion-item.chosen').length).toBe(1);

    const several = await render({
      multiple: true,
      selectedValues: ['niche 9', 'niche 5'],
    });
    reveal.calls.reset();
    several.componentInstance.ionViewDidEnter();
    expect(
      (reveal.calls.mostRecent().object as HTMLElement)
        .querySelector('.choice-label')
        ?.textContent?.trim(),
    ).toBe('Niche 5');
  });

  it('offers an archived grinder only when chosen already, or as a section when several are chosen', async () => {
    expect(labels((await render({})).nativeElement as HTMLElement)).toEqual([
      'Hand',
      'Zassenhaus',
    ]);
    expect(
      labels(
        (await render({ selectedValues: ['old'] }))
          .nativeElement as HTMLElement,
      ),
    ).toEqual(['Hand', 'Old', 'Zassenhaus']);

    const fixture = await render({ multiple: true, showFinished: true });
    const element = fixture.nativeElement as HTMLElement;
    expect(labels(element)).toEqual(['Hand', 'Zassenhaus', 'Old']);
    expect(
      [...element.querySelectorAll('h2')].map((title) =>
        title.textContent?.trim(),
      ),
    ).toEqual(['All', 'Archive']);
  });

  it('never offers a grinder merged into another, not even in the archive', async () => {
    entries.set([
      {
        ...mill('Hand'),
        burrs: [
          {
            config: { uuid: 'old', unix_timestamp: 1 },
            name: 'Old',
            archived: false,
          },
        ],
      },
      mill('Old', true),
    ]);

    const fixture = await render({ multiple: true, showFinished: true });
    expect(labels(fixture.nativeElement as HTMLElement)).toEqual(['Hand']);
  });

  it('chooses one grinder by its uuid and name', async () => {
    const fixture = await render({ selectedValues: ['zassenhaus'] });
    fixture.componentInstance.radioSelection.set('hand');

    fixture.componentInstance.choose();

    expect(dismiss).toHaveBeenCalledOnceWith(
      { selected_values: ['hand'], selected_text: 'Hand' },
      undefined,
      MillModalSelectComponent.COMPONENT_ID,
    );
  });

  it('stays open when no grinder or one no longer stored is chosen', async () => {
    const fixture = await render({});
    fixture.componentInstance.choose();
    fixture.componentInstance.radioSelection.set('deleted');
    fixture.componentInstance.choose();

    expect(dismiss).not.toHaveBeenCalled();
  });

  it('chooses several grinders by name and drops ones no longer stored', async () => {
    const fixture = await render({
      multiple: true,
      selectedValues: ['old', 'deleted'],
    });
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelectorAll('ion-checkbox').length).toBe(2);
    expect(fixture.componentInstance.multipleSelection()).toEqual({
      old: true,
      deleted: true,
    });

    fixture.componentInstance.tick('hand', true);
    fixture.componentInstance.tick('zassenhaus', true);
    fixture.componentInstance.tick('old', false);
    fixture.componentInstance.tick('zassenhaus', false);
    fixture.componentInstance.tick('zassenhaus', true);
    fixture.componentInstance.choose();

    expect(dismiss).toHaveBeenCalledOnceWith(
      {
        selected_values: ['hand', 'zassenhaus'],
        selected_text: 'Hand, Zassenhaus',
      },
      undefined,
      MillModalSelectComponent.COMPONENT_ID,
    );
  });

  it('ticks and unticks a grinder by its checkbox', async () => {
    const fixture = await render({ multiple: true, selectedValues: ['hand'] });
    const element = fixture.nativeElement as HTMLElement;
    const boxes = () => [
      ...element.querySelectorAll<HTMLIonCheckboxElement>('ion-checkbox'),
    ];
    const toggle = async (index: number, checked: boolean) => {
      boxes()[index].dispatchEvent(
        new CustomEvent('ionChange', { detail: { checked } }),
      );
      await fixture.whenStable();
    };
    expect(boxes().map((box) => box.checked)).toEqual([true, false]);

    await toggle(1, true);
    await toggle(0, false);

    expect(fixture.componentInstance.multipleSelection()).toEqual({
      hand: false,
      zassenhaus: true,
    });
    expect(boxes().map((box) => box.checked)).toEqual([false, true]);
  });

  it('closes as its own dialog without a choice', async () => {
    const fixture = await render({});

    fixture.componentInstance.dismiss();

    expect(dismiss).toHaveBeenCalledOnceWith(
      undefined,
      undefined,
      MillModalSelectComponent.COMPONENT_ID,
    );
  });

  describe('with the burrs of the brew form', () => {
    function df64(): DeepReadonly<IMill> {
      const entry = JSON.parse(JSON.stringify(mill('DF64'))) as IMill;
      entry.grind_scale = { kind: 'clicks', step: 1, min: 0, max: 90 };
      entry.burrs = [
        {
          config: { uuid: 'df64', unix_timestamp: 1 },
          name: 'Original',
          archived: false,
        },
        {
          config: { uuid: 'ssp', unix_timestamp: 2 },
          name: 'SSP',
          archived: false,
        },
      ];
      return freezeInDev(entry);
    }

    beforeEach(() => {
      entries.set([df64(), mill('Hand')]);
      storedBrews = [
        {
          config: { uuid: 'b1', unix_timestamp: 5 },
          mill: 'df64',
          grind_size: '14',
        },
      ];
    });

    it('offers a row "grinder – burrs" per active burrs from two on', async () => {
      const fixture = await render({ withBurrs: true });
      const element = fixture.nativeElement as HTMLElement;

      expect(labels(element)).toEqual([
        'DF64 – Original',
        'DF64 – SSP',
        'Hand',
      ]);
      expect(element.querySelectorAll('ion-radio').length).toBe(3);
      expect(element.textContent).toContain('14');
    });

    it('says which burrs are installed, whatever the last brew was made with', async () => {
      storedBrews = [
        {
          config: { uuid: 'b2', unix_timestamp: 9 },
          mill: 'df64',
          mill_burr: 'ssp',
          grind_size: '20',
        },
      ];
      const fixture = await render({ withBurrs: true });
      const rows = [
        ...(fixture.nativeElement as HTMLElement).querySelectorAll('ion-radio'),
      ];

      expect(
        rows.map((row) => row.querySelector('.installed')?.textContent),
      ).toEqual([`· ${en.MILL_BURR_INSTALLED}`, undefined, undefined]);
    });

    it('shows the last grind size of burrs in the language of the app', async () => {
      const translate = TestBed.inject(TranslateService);
      translate.setTranslation('de', en);
      translate.use('de');
      const entry = JSON.parse(JSON.stringify(df64())) as IMill;
      entry.grind_scale = { kind: 'number', step: 0.1, min: 0, max: 10 };
      entries.set([freezeInDev(entry)]);
      storedBrews = [
        {
          config: { uuid: 'b1', unix_timestamp: 5 },
          mill: 'df64',
          grind_size: '2.8',
        },
      ];
      const fixture = await render({ withBurrs: true });
      const element = fixture.nativeElement as HTMLElement;

      expect(element.querySelector('ion-radio p')?.textContent).toContain(
        '2,8',
      );
    });

    it('starts on the burrs of the brew, else on the installed ones', async () => {
      let fixture = await render({
        withBurrs: true,
        selectedValues: ['df64'],
        selectedBurr: 'ssp',
      });
      expect(fixture.componentInstance.radioSelection()).toBe('df64|ssp');

      fixture = await render({ withBurrs: true, selectedValues: ['df64'] });
      expect(fixture.componentInstance.radioSelection()).toBe('df64|df64');
    });

    it('chooses the grinder with its burrs', async () => {
      const fixture = await render({ withBurrs: true });
      fixture.componentInstance.radioSelection.set('df64|ssp');

      fixture.componentInstance.choose();

      expect(dismiss).toHaveBeenCalledOnceWith(
        {
          selected_values: ['df64'],
          selected_text: 'DF64 – SSP',
          selected_burr: 'ssp',
        },
        undefined,
        MillModalSelectComponent.COMPONENT_ID,
      );
    });

    describe('for an edited brew whose burrs are archived', () => {
      function withArchived(base: boolean): DeepReadonly<IMill> {
        const entry = JSON.parse(JSON.stringify(df64())) as IMill;
        entry.burrs[0].archived = base;
        entry.burrs.push({
          config: { uuid: 'old', unix_timestamp: 3 },
          name: 'Old',
          archived: true,
        });
        return freezeInDev(entry);
      }

      it('offers and keeps them though only one active burrs are left', async () => {
        entries.set([withArchived(true), mill('Hand')]);
        const fixture = await render({
          withBurrs: true,
          keepsBurr: true,
          selectedValues: ['df64'],
          selectedBurr: 'old',
        });

        expect(labels(fixture.nativeElement as HTMLElement)).toEqual([
          'DF64 – SSP',
          'DF64 – Old (archived)',
          'Hand',
        ]);
        fixture.componentInstance.choose();
        expect(dismiss.calls.mostRecent().args[0]).toEqual(
          jasmine.objectContaining({ selected_burr: 'old' }),
        );
      });

      it('starts on the archived base burrs rather than on the installed ones', async () => {
        entries.set([withArchived(true), mill('Hand')]);
        const fixture = await render({
          withBurrs: true,
          keepsBurr: true,
          selectedValues: ['df64'],
        });
        expect(fixture.componentInstance.radioSelection()).toBe('df64|df64');
      });

      it('offers them only to the brew that has them', async () => {
        entries.set([withArchived(false), mill('Hand')]);
        const fixture = await render({
          withBurrs: true,
          selectedValues: ['df64'],
          selectedBurr: 'old',
        });
        expect(labels(fixture.nativeElement as HTMLElement)).toEqual([
          'DF64 – Original',
          'DF64 – SSP',
          'Hand',
        ]);
      });
    });

    it('shows one row per grinder outside the brew form', async () => {
      const fixture = await render({});
      expect(labels(fixture.nativeElement as HTMLElement)).toEqual([
        'DF64',
        'Hand',
      ]);
    });
  });
});
