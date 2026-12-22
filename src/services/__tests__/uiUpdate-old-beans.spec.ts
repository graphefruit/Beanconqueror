import { TestBed } from '@angular/core/testing';

import { ModalController, Platform } from '@ionic/angular';

import { Bean } from '../../classes/bean/bean';
import { Settings } from '../../classes/settings/settings';
import { MemoryDatabase } from '../../test-utils/memory-database';
import { BrewReferencesService } from '../brewReferences/brew-references.service';
import { ChangeTrackingMigrationService } from '../changeTracking/change-tracking-migration.service';
import { DuplicateEntriesMigrationService } from '../changeTracking/duplicate-entries-migration.service';
import { UIAlert } from '../uiAlert';
import { UIBeanStorage } from '../uiBeanStorage';
import { UIBrewStorage } from '../uiBrewStorage';
import { UIFileHelper } from '../uiFileHelper';
import { UIHelper } from '../uiHelper';
import { UIMillStorage } from '../uiMillStorage';
import { UIPreparationStorage } from '../uiPreparationStorage';
import { UISettingsStorage } from '../uiSettingsStorage';
import { UIUpdate } from '../uiUpdate';
import { UiVersionStorage } from '../uiVersionStorage';

/** Runs one data update, as the start-up check does. */
function runUpdate(_uiUpdate: UIUpdate, _version: string): Promise<boolean> {
  return (
    _uiUpdate as unknown as {
      __updateDataVersion(_version: string): Promise<boolean>;
    }
  ).__updateDataVersion(_version);
}

type StoredBean = Record<string, any>;

/** A bean as old versions stored it, also in their backups. */
function oldBean(uuid: string, fields: StoredBean): StoredBean {
  return {
    ...(JSON.parse(JSON.stringify(new Bean())) as StoredBean),
    config: { uuid, unix_timestamp: 1 },
    ...fields,
  };
}

describe('UIUpdate on the beans of old versions', () => {
  let database: MemoryDatabase;
  let beans: UIBeanStorage;
  let uiUpdate: UIUpdate;

  beforeEach(() => {
    database = new MemoryDatabase();
    const settings = new Settings();
    TestBed.configureTestingModule({
      providers: [
        ...database.providers(),
        UIUpdate,
        {
          provide: UIBrewStorage,
          useValue: { getAllEntries: () => [], getRawEntries: () => [] },
        },
        { provide: UIMillStorage, useValue: { getAllEntries: () => [] } },
        {
          provide: UIPreparationStorage,
          useValue: { getAllEntries: () => [] },
        },
        {
          provide: UISettingsStorage,
          useValue: {
            getSettings: () => settings,
            saveSettings: () => Promise.resolve(true),
          },
        },
        { provide: UiVersionStorage, useValue: {} },
        { provide: ChangeTrackingMigrationService, useValue: {} },
        { provide: DuplicateEntriesMigrationService, useValue: {} },
        {
          provide: BrewReferencesService,
          useValue: { addStandardMill: () => Promise.resolve(true) },
        },
        { provide: Platform, useValue: { is: () => false } },
        { provide: ModalController, useValue: {} },
        { provide: UIFileHelper, useValue: {} },
        { provide: UIAlert, useValue: {} },
        { provide: UIHelper, useValue: {} },
      ],
    });
    beans = TestBed.inject(UIBeanStorage);
    uiUpdate = TestBed.inject(UIUpdate);
  });

  /** Stores the beans, reads them as a start does and runs the update. */
  async function update(version: string, stored: StoredBean[]) {
    database.values.set('BEANS', structuredClone(stored));
    await beans.initializeStorage();
    expect(await runUpdate(uiUpdate, version)).toBeTrue();
    return database.values.get('BEANS') as StoredBean[];
  }

  it('UPDATE_1 keeps the one photo of a bean as its first photo', async () => {
    const [bean] = await update('UPDATE_1', [
      oldBean('photo', { filePath: 'photo.jpg', attachments: [] }),
    ]);

    expect(bean.attachments).toEqual(['photo.jpg']);
    expect('filePath' in bean).toBeFalse();
  });

  it('UPDATE_1 moves country, variety and processing of the bean into its first variety', async () => {
    const [bean] = await update('UPDATE_1', [
      oldBean('origin', {
        country: 'Kenya',
        variety: 'SL28',
        processing: 'Washed',
        bean_information: [],
      }),
    ]);

    expect(bean.bean_information).toEqual([
      { country: 'Kenya', variety: 'SL28', processing: 'Washed' },
    ]);
    expect('country' in bean).toBeFalse();
    expect('variety' in bean).toBeFalse();
    expect('processing' in bean).toBeFalse();
  });

  it('UPDATE_1 gives a bean without origin one empty variety', async () => {
    const [bean] = await update('UPDATE_1', [
      oldBean('plain', { bean_information: [] }),
    ]);

    expect(bean.bean_information).toEqual([{}]);
  });

  it('UPDATE_1 turns cost and weight written as text into numbers', async () => {
    const [bean] = await update('UPDATE_1', [
      oldBean('text', { cost: '12.5', weight: '250' }),
    ]);

    expect(bean.cost).toBe(12.5);
    expect(bean.weight).toBe(250);
  });

  const roast = (first: number, second: number) => ({
    ...(JSON.parse(
      JSON.stringify(new Bean().bean_roast_information),
    ) as object),
    bean_uuid: 'green',
    first_crack_minute: first,
    second_crack_minute: second,
  });

  it('UPDATE_15 turns the crack times from minutes into seconds', async () => {
    const stored = await update('UPDATE_15', [
      oldBean('roasted', { bean_roast_information: roast(9.5, 11.25) }),
      oldBean('rounded', { bean_roast_information: roast(8.333, 0) }),
    ]);

    expect(stored[0].bean_roast_information.first_crack_minute).toBe(570);
    expect(stored[0].bean_roast_information.second_crack_minute).toBe(675);
    expect(stored[1].bean_roast_information.first_crack_minute).toBe(500);
    expect(stored[1].bean_roast_information.second_crack_minute).toBe(0);
  });

  it('UPDATE_15 run again converts only the beans it has not converted yet', async () => {
    // The app was closed after the first bean, before the update was recorded.
    const stored = await update('UPDATE_15', [
      oldBean('converted', { bean_roast_information: roast(570, 675) }),
      oldBean('open', { bean_roast_information: roast(1, 59.5) }),
    ]);

    expect(stored[0].bean_roast_information.first_crack_minute).toBe(570);
    expect(stored[0].bean_roast_information.second_crack_minute).toBe(675);
    expect(stored[1].bean_roast_information.first_crack_minute).toBe(60);
    expect(stored[1].bean_roast_information.second_crack_minute).toBe(3570);
    // With the list of the done updates lost, it runs on all of them.
    expect(await update('UPDATE_15', stored)).toEqual(stored);
  });

  it('UPDATE_15 stays open when a bean was not stored and converts it at the next start', async () => {
    database.values.set('BEANS', [
      oldBean('roasted', { bean_roast_information: roast(8.5, 10) }),
    ]);
    await beans.initializeStorage();
    database.failingWrites.add('BEANS');

    expect(await runUpdate(uiUpdate, 'UPDATE_15')).toBeFalse();

    database.failingWrites.clear();
    const [bean] = await update('UPDATE_15', database.entries('BEANS'));

    expect(bean.bean_roast_information.first_crack_minute).toBe(510);
    expect(bean.bean_roast_information.second_crack_minute).toBe(600);
  });
});
