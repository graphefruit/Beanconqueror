import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import moment from 'moment';

import en from '../../../../assets/i18n/en.json';
import { Mill } from '../../../../classes/mill/mill';
import { Settings } from '../../../../classes/settings/settings';
import { IMill } from '../../../../interfaces/mill/iMill';
import { ISettings } from '../../../../interfaces/settings/iSettings';
import { HITS_ANNOUNCE_DELAY_MS } from '../../../../services/a11y/announce-hits';
import { Announcer } from '../../../../services/a11y/announcer.service';
import { UIFileHelper } from '../../../../services/uiFileHelper';
import { UIMillHelper } from '../../../../services/uiMillHelper';
import {
  BrewUsageStore,
  buildEquipmentUsage,
} from '../../../../stores/brews/brew-usage.store';
import { DeepReadonly, freezeInDev } from '../../../../stores/core/read-only';
import { installedBurr } from '../../../../stores/mills/burr-rules';
import { MillStore } from '../../../../stores/mills/mill.store';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { DrawnChooser } from '../../../brew/sheets/__tests__/drawn-chooser';
import { MillModalSelectComponent } from '../mill-modal-select.component';

function mill(name: string, fields: Partial<IMill> = {}): DeepReadonly<IMill> {
  const entry = new Mill();
  entry.name = name;
  entry.config.uuid = name.toLowerCase();
  Object.assign(entry, fields);
  return freezeInDev(JSON.parse(JSON.stringify(entry)) as IMill);
}

const burr = (uuid: string, name: string, archived = false) => ({
  config: { uuid, unix_timestamp: uuid === 'df64' ? 1 : 2 },
  name,
  archived,
});
const CLICKS = { kind: 'clicks', step: 1, min: 0, max: 90 } as const;
const df64 = (...more: ReturnType<typeof burr>[]) =>
  mill('DF64', {
    grind_scale: CLICKS,
    burrs: [burr('df64', 'Original'), burr('ssp', 'SSP'), ...more],
  });

type StoredBrew = Record<string, unknown>;
const brewed = (
  of: string,
  at: number,
  fields: StoredBrew = {},
): StoredBrew => ({
  mill: of,
  method_of_preparation: 'v60',
  config: { uuid: `b${at}`, unix_timestamp: at },
  ...fields,
});

describe('MillModalSelectComponent', () => {
  const entries = signal<readonly DeepReadonly<IMill>[]>([]);
  const settings = signal<DeepReadonly<ISettings>>(new Settings());
  const brews = signal<readonly StoredBrew[]>([]);
  let announce: jasmine.Spy;
  let addMill: jasmine.Spy<() => Promise<void>>;
  let chooser: DrawnChooser;

  beforeEach(() => {
    // Stored in this order, which is not the order by name.
    entries.set([
      mill('Zassenhaus'),
      mill('Hand'),
      mill('Old', { finished: true }),
    ]);
    settings.set(new Settings());
    brews.set([]);
    announce = jasmine.createSpy('announce');
    addMill = jasmine.createSpy('addMill').and.resolveTo();
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: MillStore, useValue: { entries } },
        {
          provide: BrewUsageStore,
          useValue: {
            byMill: () => buildEquipmentUsage(brews(), 'mill'),
            storedBrewsOf: (key: string, uuid: string) =>
              brews().filter((brew) => brew[key] === uuid),
          },
        },
        { provide: SettingsStore, useValue: { settings } },
        { provide: Announcer, useValue: { announce } },
        { provide: UIMillHelper, useValue: { addMill } },
        {
          provide: UIFileHelper,
          useValue: { getInternalFileSrc: () => Promise.resolve(undefined) },
        },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.use('en');
  });
  afterEach(() => chooser.remove());

  const open = async (inputs: Record<string, unknown> = {}) => {
    chooser = await DrawnChooser.open(MillModalSelectComponent, inputs);
  };

  it('tells of a grinder without burrs its last grind size, its speed and its last use', async () => {
    entries.update((all) => [
      ...all,
      mill('Niche', {
        grind_scale: { kind: 'number', step: 0.5, min: 0, max: 50 },
      }),
    ]);
    brews.set([
      brewed('niche', moment().unix(), { grind_size: '14.5', mill_speed: 900 }),
    ]);
    await open({ withBurrs: true });

    expect(chooser.names).toEqual(['Niche', 'Hand', 'Zassenhaus']);
    const niche = chooser.row('Niche');
    expect(niche.querySelector('.words').textContent).toContain('1 brew');
    expect(niche.querySelector('.words').textContent).toContain('last today');
    expect(niche.querySelector('.end').textContent).toMatch(
      /last\s*14\.5\s*900\s*rpm/,
    );
    expect(niche.ariaLabel).toMatch(
      /^Niche, .*1 brew, last today, last 14\.5, 900 revolutions per minute$/,
    );
    // One that was never used says nothing of it.
    expect(chooser.row('Hand').querySelector('.end')).toBeNull();
  });

  it('writes a grind size in the language of the app and counts it in the unit of its scale', async () => {
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', en);
    translate.use('de');
    entries.set([
      mill('Kinu', { grind_scale: CLICKS }),
      mill('Niche', {
        grind_scale: { kind: 'number', step: 0.5, min: 0, max: 50 },
      }),
    ]);
    brews.set([
      brewed('kinu', 9, { grind_size: '24' }),
      brewed('niche', 5, { grind_size: '14.5' }),
    ]);
    await open();

    expect(chooser.texts('.value')).toEqual(['24 clicks', '14,5']);
  });

  it('gives a grind size in many words a line of its own', async () => {
    brews.set([brewed('hand', 5, { grind_size: 'somewhere near three' })]);
    await open();

    expect(chooser.texts('.end')).toEqual([]);
    expect(chooser.row('Hand').textContent).toContain(
      'Last grind setting: somewhere near three',
    );
  });

  it('passes over the last brew where that has no grind size, and survives damaged ones', async () => {
    brews.set([
      brewed('hand', 5, { grind_size: 12 }),
      brewed('hand', 9, { grind_size: null, mill_speed: 'fast' }),
      { mill: 'hand' },
    ]);
    await open();

    expect(chooser.texts('.value').length).toBeLessThanOrEqual(1);
    expect(chooser.names).toEqual(['Hand', 'Zassenhaus']);
  });

  it('offers the grinders last used with the method on top, each group by its heading', async () => {
    brews.set([brewed('zassenhaus', 3)]);
    await open({ preparationId: 'v60' });

    expect(chooser.names).toEqual(['Zassenhaus', 'Hand']);
    const headings = ['Last used with this preparation', 'All'];
    expect(chooser.texts('ion-content h2')).toEqual(headings);
    expect(
      [
        ...chooser
          .find('ion-content')
          .querySelectorAll<HTMLElement>('[role="radiogroup"]'),
      ].map((group) => group.ariaLabel),
    ).toEqual(headings);
  });

  it('closes with the grinder that is tapped, also with the one chosen already', async () => {
    for (const [name, uuid] of [
      ['Hand', 'hand'],
      ['Zassenhaus', 'zassenhaus'],
    ]) {
      await open({ selectedValues: ['zassenhaus'] });
      await chooser.tap(name);
      expect(chooser.closed).toEqual({
        data: { uuids: [uuid], burr: undefined },
        role: 'choose',
      });
      chooser.remove();
    }
  });

  it('searches from nine grinders on, says how many it found, and keeps a row for the Tab key', async () => {
    entries.set([
      ...Array.from({ length: 9 }, (_, at) => mill(`Niche ${at}`)),
      mill('Comandante'),
    ]);
    await open({ selectedValues: ['niche 3'] });
    await chooser.search('coman');
    expect(chooser.names).toEqual(['Comandante']);
    expect(chooser.rows[0].tabIndex).toBe(0);
    await new Promise((done) => setTimeout(done, HITS_ANNOUNCE_DELAY_MS + 50));
    expect(announce).toHaveBeenCalledOnceWith('1 result');

    await chooser.search('kinu');
    expect(chooser.texts('app-empty-state')).toEqual([
      'No grinder matches “kinu”.',
    ]);
  });

  it('chooses a grinder that is added from here, and stays where none was saved', async () => {
    await open({ selectedValues: ['hand'] });
    await chooser.press('Add grinder');
    expect(addMill).toHaveBeenCalledTimes(1);
    expect(chooser.closed).toBeUndefined();

    addMill.and.callFake(() => {
      entries.update((all) => [...all, mill('Kinu')]);
      return Promise.resolve();
    });
    await chooser.press('Add grinder');
    expect(chooser.closed?.data).toEqual({ uuids: ['kinu'], burr: undefined });
  });

  it('has an archived grinder in the archive, and without that only the one chosen already', async () => {
    await open();
    expect(chooser.names).toEqual(['Hand', 'Zassenhaus']);
    chooser.remove();

    await open({ selectedValues: ['old'] });
    expect(chooser.names).toEqual(['Hand', 'Old', 'Zassenhaus']);
    expect(chooser.checked).toEqual(['Old']);
    chooser.remove();

    await open({ showFinished: true });
    expect(chooser.texts('app-fold-section button')[0]).toContain('Archive');
  });

  it('never offers a grinder merged into another, not even in the archive', async () => {
    entries.set([
      mill('Hand', { burrs: [burr('old', 'Old')] }),
      mill('Old', { finished: true }),
    ]);
    await open({ showFinished: true });
    expect(chooser.names).toEqual(['Hand']);
    expect(chooser.texts('app-fold-section')).toEqual([]);
  });

  describe('with the burrs of a brew', () => {
    beforeEach(() => {
      entries.set([df64(), mill('Hand')]);
      brews.set([
        brewed('df64', 5, { grind_size: '14' }),
        brewed('df64', 9, {
          mill_burr: 'ssp',
          grind_size: '20',
          mill_speed: 600,
        }),
      ]);
    });
    const withBurrs = (inputs: Record<string, unknown> = {}) =>
      open({ withBurrs: true, selectedValues: ['df64'], ...inputs });

    it('has a row for each of the active burrs, and says in words which are installed', async () => {
      await withBurrs();

      expect(chooser.names).toEqual(['Original', 'SSP', 'Hand']);
      // Whatever the last brew was made with.
      expect(chooser.row('Original').textContent).toContain('installed');
      expect(chooser.row('SSP').textContent).not.toContain('installed');
      expect(chooser.row('SSP').querySelector('.end').textContent).toMatch(
        /20[^]*600/,
      );
      expect(chooser.row('SSP').ariaLabel).toMatch(/^DF64 – SSP, 1 brew, last/);
    });

    it('starts on the burrs of the brew, else on the installed ones', async () => {
      await withBurrs({ selectedBurr: 'ssp' });
      expect(chooser.checked).toEqual(['SSP']);
      chooser.remove();
      await withBurrs();
      expect(chooser.checked).toEqual(['Original']);
    });

    it('closes with other burrs for this brew and leaves the installed ones as they are', async () => {
      await withBurrs();
      const before = entries();
      await chooser.tap('SSP');

      expect(chooser.closed?.data).toEqual({ uuids: ['df64'], burr: 'ssp' });
      expect(entries()).toBe(before);
      expect(installedBurr(entries()[0])?.name).toBe('Original');
    });

    it('keeps archived burrs only for the stored brew that has them', async () => {
      entries.set([df64(burr('old', 'Old', true))]);
      await withBurrs({ selectedBurr: 'old' });
      expect(chooser.names).toEqual(['Original', 'SSP']);
      chooser.remove();

      await withBurrs({ selectedBurr: 'old', keepsBurr: true });
      expect(chooser.names).toEqual(['Original', 'SSP', 'Old']);
      expect(chooser.checked).toEqual(['Old']);
      expect(chooser.row('Old').textContent).toContain('Archive');
    });

    it('has one row for each grinder where burrs are not asked for', async () => {
      await open();
      expect(chooser.names).toEqual(['DF64', 'Hand']);
    });
  });
});
