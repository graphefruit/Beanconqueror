import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { Water } from '../../../../classes/water/water';
import { WaterInformationCardComponent } from '../../../../components/water-information-card/water-information-card.component';
import { WATER_TYPES } from '../../../../enums/water/waterTypes';
import { IWater } from '../../../../interfaces/water/iWater';
import { RequiredFields } from '../../../../services/a11y/required-fields.service';
import { UIAlert } from '../../../../services/uiAlert';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIBrewHelper } from '../../../../services/uiBrewHelper';
import { UIImage } from '../../../../services/uiImage';
import { UIToast } from '../../../../services/uiToast';
import { UIWaterHelper } from '../../../../services/uiWaterHelper';
import { UIWaterStorage } from '../../../../services/uiWaterStorage';
import { BrewUsageStore } from '../../../../stores/brews/brew-usage.store';
import { WaterStore } from '../../../../stores/waters/water.store';
import { MemoryDatabase } from '../../../../test-utils/memory-database';
import { WaterAddTypeComponent } from '../water-add-type/water-add-type.component';
import { WaterEditComponent } from '../water-edit/water-edit.component';

function storedWater(uuid: string, fields: Partial<IWater> = {}): IWater {
  const water = new Water();
  Object.assign(water, fields);
  water.config.uuid = uuid;
  water.config.unix_timestamp = 1_700_000_000;
  return JSON.parse(JSON.stringify(water)) as IWater;
}

/**
 * The writes of the water forms and card, through the water store into the
 * real water storage. A failed save leaves the stored water and the one in
 * memory as they were, the user gets one message and no success.
 */
describe('Saving waters', () => {
  let db: MemoryDatabase;
  let storage: UIWaterStorage;
  let showInfoToast: jasmine.Spy;
  let showMessage: jasmine.Spy;
  let report: jasmine.Spy;
  let dismiss: jasmine.Spy;
  let deleteRemovedPhotos: jasmine.Spy;

  const stored = () => db.values.get('WATER') as IWater[];
  const entry = (uuid: string) =>
    TestBed.inject(WaterStore)
      .entries()
      .find((water) => water.config.uuid === uuid);
  /** Messages the user got: from the storage and from the caller. */
  const messages = () =>
    (UIAlert.getInstance().showMessage as jasmine.Spy).calls.count() +
    showMessage.calls.count();

  beforeEach(async () => {
    db = new MemoryDatabase();
    showInfoToast = jasmine.createSpy('showInfoToast');
    showMessage = jasmine.createSpy('showMessage').and.resolveTo();
    report = jasmine.createSpy('report').and.resolveTo();
    dismiss = jasmine.createSpy('dismiss');
    deleteRemovedPhotos = jasmine
      .createSpy('deleteRemovedPhotos')
      .and.resolveTo();
    TestBed.configureTestingModule({
      providers: [
        ...db.providers(),
        { provide: UIToast, useValue: { showInfoToast } },
        { provide: UIAlert, useValue: { showMessage } },
        { provide: ModalController, useValue: { dismiss } },
        {
          provide: UIImage,
          useValue: {
            deleteRemovedPhotos,
            deleteAddedPhotos: () => Promise.resolve(),
          },
        },
        {
          provide: UIAnalytics,
          useValue: {
            trackEvent: () => undefined,
            trackContentImpression: () => undefined,
          },
        },
        { provide: RequiredFields, useValue: { report } },
        { provide: BrewUsageStore, useValue: { byWater: signal(new Map()) } },
        { provide: UIWaterHelper, useValue: {} },
        { provide: UIBrewHelper, useValue: {} },
      ],
    });
    // Not rendered: saving does not go through the template.
    for (const component of [
      WaterAddTypeComponent,
      WaterEditComponent,
      WaterInformationCardComponent,
    ]) {
      TestBed.overrideComponent(component, {
        set: { template: '', imports: [] },
      });
    }
    db.values.set('WATER', [
      storedWater('a', { name: 'Tap', note: 'old', calcium: 12 }),
      storedWater('b', { name: 'Glacial', finished: true }),
    ]);
    storage = TestBed.inject(UIWaterStorage);
    await storage.initializeStorage();
  });

  describe('in the add form', () => {
    function form(type: WATER_TYPES): WaterAddTypeComponent {
      const fixture = TestBed.createComponent(WaterAddTypeComponent);
      fixture.componentRef.setInput('type', type);
      fixture.detectChanges();
      return fixture.componentInstance;
    }

    it('stores a water of its own, tells of it and closes', async () => {
      const add = form(WATER_TYPES.CUSTOM_WATER);
      expect(add.data.name).toBe('');
      add.data.name = 'New';

      await add.add();

      expect(stored().map((water) => water.name)).toEqual([
        'Tap',
        'Glacial',
        'New',
      ]);
      expect(stored()[2].type).toBe(WATER_TYPES.CUSTOM_WATER);
      expect(showInfoToast).toHaveBeenCalledOnceWith(
        'TOAST_WATER_ADDED_SUCCESSFULLY',
      );
      expect(dismiss).toHaveBeenCalledOnceWith(
        { dismissed: true, added: true },
        undefined,
        WaterAddTypeComponent.COMPONENT_ID,
      );
    });

    it('stores a recipe with its name and minerals', async () => {
      await form(WATER_TYPES.EMPIRICAL_WATER_GLACIAL).add();

      const added = stored()[2];
      expect(added.name).toBe('WATER_TYPE_EMPIRICAL_WATER_GLACIAL');
      expect(added.type).toBe(WATER_TYPES.EMPIRICAL_WATER_GLACIAL);
      expect([added.general_hardness, added.tds, added.note]).toEqual([
        34.6,
        70.2,
        'https://empiricalwater.com/',
      ]);
    });

    const THIRD_WAVE = 'https://thirdwavewater.com/';
    const EMPIRICAL = 'https://empiricalwater.com/';
    // [type, GH, KH, Ca, Mg, Na, K, TDS, note], in mg/l and ppm.
    const recipes: [WATER_TYPES, ...number[], string][] = [
      [
        WATER_TYPES.THIRD_WAVE_WATER_CLASSIC_LIGHT_ROAST_PROFILE,
        ...[220, 35, 45, 95, 10, 0, 150],
        THIRD_WAVE,
      ],
      [
        WATER_TYPES.THIRD_WAVE_WATER_MEDIUM_ROAST_PROFILE,
        ...[210, 85, 45, 90, 0, 15, 150],
        THIRD_WAVE,
      ],
      [
        WATER_TYPES.THIRD_WAVE_WATER_DARK_ROAST_PROFILE,
        ...[160, 137, 40, 60, 80, 0, 180],
        THIRD_WAVE,
      ],
      [
        WATER_TYPES.THIRD_WAVE_WATER_LOW_ACID_PROFILE,
        ...[160, 180, 0, 60, 80, 40, 220],
        THIRD_WAVE,
      ],
      [
        WATER_TYPES.THIRD_WAVE_WATER_ESPRESSO_MACHINE_PROFILE,
        ...[210, 85, 45, 90, 0, 15, 150],
        THIRD_WAVE,
      ],
      [
        WATER_TYPES.THIRD_WAVE_WATER_COLD_BREW_PROFILE,
        ...[180, 180, 0, 60, 80, 40, 220],
        THIRD_WAVE,
      ],
      [
        WATER_TYPES.PURE_COFFEE_WATER,
        ...[65, 45, 0, 16, 21, 0, 110],
        'https://www.purecoffeewater.com/',
      ],
      [
        WATER_TYPES.EMPIRICAL_WATER_SPRING,
        ...[65.2, 64.1, 17.5, 5.2, 17.8, 2, 156.7],
        EMPIRICAL,
      ],
      [
        WATER_TYPES.EMPIRICAL_WATER_GLACIAL,
        ...[34.6, 29.4, 9.3, 2.8, 5.7, 1, 70.2],
        EMPIRICAL,
      ],
    ];

    it('stores each recipe with its minerals', async () => {
      for (const [type, ...expected] of recipes) {
        await form(type).add();
        const added = stored()[stored().length - 1];
        expect([
          added.type,
          added.general_hardness,
          added.total_alkalinity,
          added.calcium,
          added.magnesium,
          added.sodium,
          added.potassium,
          added.tds,
          added.note,
        ])
          .withContext(type)
          .toEqual([type, ...expected]);
        expect(added.tds_type).toBe('PPM' as IWater['tds_type']);
        expect(added.calcium_type).toBe('MG_L' as IWater['calcium_type']);
      }
      const spring = stored().find(
        (water) => water.type === WATER_TYPES.EMPIRICAL_WATER_SPRING,
      );
      expect([spring.chloride, spring.sulfate]).toEqual([15, 20.7]);
      expect(stored().length).toBe(2 + recipes.length);
    });

    it('stores nothing and asks for the name when it is missing', async () => {
      await form(WATER_TYPES.CUSTOM_WATER).add();

      expect(stored().length).toBe(2);
      expect(report).toHaveBeenCalledTimes(1);
      expect(dismiss).not.toHaveBeenCalled();
    });

    it('stays open with one message when the water could not be saved', async () => {
      db.failingWrites.add('WATER');
      const add = form(WATER_TYPES.CUSTOM_WATER);
      add.data.name = 'New';

      await add.add();

      expect(stored().length).toBe(2);
      expect(storage.getAllEntries().length).toBe(2);
      expect(TestBed.inject(WaterStore).entries().length).toBe(2);
      expect(messages()).toBe(1);
      expect(showInfoToast).not.toHaveBeenCalled();
      expect(dismiss).not.toHaveBeenCalled();
      expect(add.data.name).toBe('New');
    });
  });

  describe('in the edit form', () => {
    function form(uuid: string): WaterEditComponent {
      const fixture = TestBed.createComponent(WaterEditComponent);
      fixture.componentRef.setInput('water', entry(uuid));
      fixture.detectChanges();
      return fixture.componentInstance;
    }

    it('edits a copy of the water and stores it', async () => {
      const edit = form('a');
      edit.data.name = 'Tap v2';

      expect(entry('a').name).toBe('Tap');
      expect(edit.data).toBeInstanceOf(Water);

      await edit.edit();

      expect(stored()[0].name).toBe('Tap v2');
      expect(stored()[0].calcium).toBe(12);
      expect(deleteRemovedPhotos).toHaveBeenCalledOnceWith(edit.data);
      expect(showInfoToast).toHaveBeenCalledOnceWith(
        'TOAST_WATER_EDITED_SUCCESSFULLY',
      );
      expect(dismiss).toHaveBeenCalledOnceWith(
        { dismissed: true },
        undefined,
        WaterEditComponent.COMPONENT_ID,
      );
    });

    it('stores nothing and asks for the name when it is missing', async () => {
      const edit = form('a');
      edit.data.name = '';
      const writes = db.writes('WATER');

      await edit.edit();

      expect(db.writes('WATER')).toBe(writes);
      expect(report).toHaveBeenCalledTimes(1);
    });

    it('stays open with one message and keeps the photos when the water could not be saved', async () => {
      const edit = form('a');
      edit.data.name = 'Lost';
      db.failingWrites.add('WATER');

      await edit.edit();

      expect(stored()[0].name).toBe('Tap');
      expect(storage.getByUUID('a').name).toBe('Tap');
      expect(entry('a').name).toBe('Tap');
      expect(messages()).toBe(1);
      expect(deleteRemovedPhotos).not.toHaveBeenCalled();
      expect(showInfoToast).not.toHaveBeenCalled();
      expect(dismiss).not.toHaveBeenCalled();
      expect(edit.data.name).toBe('Lost');
    });

    it('tells once when the water is gone meanwhile', async () => {
      const edit = form('a');
      db.values.set('WATER', [stored()[1]]);
      await storage.initializeStorage();

      await edit.edit();

      expect(stored().length).toBe(1);
      expect(messages()).toBe(1);
      expect(showInfoToast).not.toHaveBeenCalled();
    });
  });

  describe('on the card', () => {
    function card(uuid: string): WaterInformationCardComponent {
      const fixture = TestBed.createComponent(WaterInformationCardComponent);
      fixture.componentRef.setInput('water', entry(uuid));
      return fixture.componentInstance;
    }

    it('archives the water and tells of it', async () => {
      await card('a').archive();

      expect(stored()[0].finished).toBeTrue();
      expect(stored()[0].note).toBe('old');
      expect(showInfoToast).toHaveBeenCalledOnceWith(
        'TOAST_WATER_ARCHIVED_SUCCESSFULLY',
      );
    });

    // Before, the card saved an archived copy unchecked and told of success
    // also when the save failed.
    it('tells of the failed save only and leaves the water current', async () => {
      db.failingWrites.add('WATER');
      const archived = card('a');

      await archived.archive();

      expect(stored()[0].finished).toBeFalse();
      expect(storage.getByUUID('a').finished).toBeFalse();
      expect(archived.water().finished).toBeFalse();
      expect(entry('a').finished).toBeFalse();
      expect(messages()).toBe(1);
      expect(showInfoToast).not.toHaveBeenCalled();
    });
  });
});
