import { provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { TranslateModule, TranslateService } from '@ngx-translate/core';

import en from '../../../../assets/i18n/en.json';
import { Mill } from '../../../../classes/mill/mill';
import { Settings } from '../../../../classes/settings/settings';
import { IMill } from '../../../../interfaces/mill/iMill';
import { ISettings } from '../../../../interfaces/settings/iSettings';
import {
  BrewUsageStore,
  EquipmentUsage,
} from '../../../../stores/brews/brew-usage.store';
import { DeepReadonly, freezeInDev } from '../../../../stores/core/read-only';
import { MillStore } from '../../../../stores/mills/mill.store';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { MillModalSelectComponent } from '../mill-modal-select.component';

function mill(name: string, finished = false): DeepReadonly<IMill> {
  const entry = new Mill();
  entry.name = name;
  entry.finished = finished;
  entry.config.uuid = name.toLowerCase();
  return freezeInDev(JSON.parse(JSON.stringify(entry)) as IMill);
}

describe('MillModalSelectComponent', () => {
  const entries = signal<readonly DeepReadonly<IMill>[]>([]);
  const byMill = signal<ReadonlyMap<string, EquipmentUsage>>(new Map());
  const settings = signal<DeepReadonly<ISettings>>(new Settings());
  let dismiss: jasmine.Spy;
  let storedBrews: unknown[];

  beforeEach(() => {
    // Stored in this order, which is not the order by name.
    entries.set([mill('Zassenhaus'), mill('Hand'), mill('Old', true)]);
    byMill.set(new Map());
    settings.set(new Settings());
    dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    storedBrews = [];
    TestBed.configureTestingModule({
      imports: [MillModalSelectComponent, TranslateModule.forRoot()],
      providers: [
        provideZonelessChangeDetection(),
        { provide: ModalController, useValue: { dismiss } },
        { provide: MillStore, useValue: { entries } },
        {
          provide: BrewUsageStore,
          useValue: { byMill, storedBrewsOf: () => storedBrews },
        },
        { provide: SettingsStore, useValue: { settings } },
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

  it('lists the current grinders by name with their last use, following the store', async () => {
    byMill.set(
      new Map([
        [
          'hand',
          {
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
      'Last used: 28.02.2026',
      'Last grind setting: 14',
      'Last used: -',
      'Last grind setting: -',
    ]);
    expect(fixture.componentInstance.radioSelection()).toBe('hand');

    entries.set([mill('Hand'), mill('Comandante')]);
    await fixture.whenStable();
    expect(labels(element)).toEqual(['Comandante', 'Hand']);
  });

  it('offers the archive only when asked for and when there are archived grinders', async () => {
    const tabs = (element: HTMLElement) =>
      element.querySelectorAll('ion-segment-button').length;

    expect(tabs((await render({})).nativeElement as HTMLElement)).toBe(1);
    const fixture = await render({ showFinished: true });
    const element = fixture.nativeElement as HTMLElement;
    expect(tabs(element)).toBe(2);

    fixture.componentInstance.segment.set('archive');
    await fixture.whenStable();
    expect(labels(element)).toEqual(['Old']);

    entries.set([mill('Hand')]);
    await fixture.whenStable();
    expect(tabs(element)).toBe(1);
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
      const scale = { kind: 'clicks' as const, step: 1, min: 0, max: 90 };
      entry.burrs = [
        {
          config: { uuid: 'df64', unix_timestamp: 1 },
          name: 'Original',
          archived: false,
          grind_scale: scale,
        },
        {
          config: { uuid: 'ssp', unix_timestamp: 2 },
          name: 'SSP',
          archived: false,
          grind_scale: scale,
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
          grind_scale: entry.burrs[0].grind_scale,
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
