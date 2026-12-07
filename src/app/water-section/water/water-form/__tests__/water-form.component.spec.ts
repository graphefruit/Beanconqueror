import { CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { TranslateModule, TranslateService } from '@ngx-translate/core';

import { Water } from '../../../../../classes/water/water';
import { PhotoAddComponent } from '../../../../../components/photo-add/photo-add.component';
import { CHOSEN_ROLE } from '../../../../../components/ui/choice-sheet/choice-sheet.component';
import { WATER_TYPES } from '../../../../../enums/water/waterTypes';
import { IWater } from '../../../../../interfaces/water/iWater';
import { RequiredFields } from '../../../../../services/a11y/required-fields.service';
import { TabletLayoutService } from '../../../../../services/tabletLayout/tablet-layout.service';
import { UIAlert } from '../../../../../services/uiAlert';
import { UIAnalytics } from '../../../../../services/uiAnalytics';
import { UIImage } from '../../../../../services/uiImage';
import { UIToast } from '../../../../../services/uiToast';
import { UIWaterStorage } from '../../../../../services/uiWaterStorage';
import { DeepReadonly } from '../../../../../stores/core/read-only';
import { WaterDraft } from '../../../../../stores/waters/water-form-rules';
import { WaterStore } from '../../../../../stores/waters/water.store';
import { MemoryDatabase } from '../../../../../test-utils/memory-database';
import { WaterFormComponent } from '../water-form.component';

function storedWater(uuid: string, fields: Partial<IWater> = {}): IWater {
  const water = new Water();
  Object.assign(water, fields);
  water.config.uuid = uuid;
  water.config.unix_timestamp = 1_700_000_000;
  return JSON.parse(JSON.stringify(water)) as IWater;
}

/** What the tests reach of the form beyond its template. */
interface FormView {
  draft: { (): WaterDraft; set(draft: WaterDraft): void };
  photos: { (): Water; set(water: Water): void };
  pick(type: WATER_TYPES | null): void;
  takeCalculated(): Promise<void>;
  save(): Promise<void>;
  chooseUnit(row: object): Promise<void>;
  sections(): { rows: { field: string; unit: string; labelledBy: string }[] }[];
}

/**
 * The water form through the water store into the real water storage: what
 * "Save" writes, that it rewrites only changed values, and that a failed
 * save keeps the form and the stored water as they were.
 */
describe('WaterFormComponent', () => {
  let db: MemoryDatabase;
  let fixture: ComponentFixture<WaterFormComponent>;
  let showInfoToast: jasmine.Spy;
  let showUndoToast: jasmine.Spy;
  let showMessage: jasmine.Spy;
  let report: jasmine.Spy;
  let deleteRemovedPhotos: jasmine.Spy;
  let trackEvent: jasmine.Spy;
  let create: jasmine.Spy;
  let closed: jasmine.Spy;

  const stored = () => db.values.get('WATER') as IWater[];
  const entry = (uuid: string): DeepReadonly<IWater> =>
    TestBed.inject(WaterStore)
      .entries()
      .find((water) => water.config.uuid === uuid);

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function form(): FormView {
    return fixture.componentInstance as unknown as FormView;
  }

  function show(props: Record<string, unknown> = {}): void {
    fixture = TestBed.createComponent(WaterFormComponent);
    for (const [key, value] of Object.entries(props)) {
      fixture.componentRef.setInput(key, value);
    }
    closed = jasmine.createSpy('closed');
    fixture.componentInstance.closed.subscribe(closed);
    fixture.detectChanges();
  }

  function type(fields: Partial<WaterDraft>): void {
    form().draft.set({ ...form().draft(), ...fields });
  }

  beforeEach(async () => {
    db = new MemoryDatabase();
    showInfoToast = jasmine.createSpy('showInfoToast').and.resolveTo();
    showUndoToast = jasmine.createSpy('showUndoToast').and.resolveTo(false);
    showMessage = jasmine.createSpy('showMessage').and.resolveTo();
    report = jasmine.createSpy('report').and.resolveTo();
    deleteRemovedPhotos = jasmine
      .createSpy('deleteRemovedPhotos')
      .and.resolveTo();
    trackEvent = jasmine.createSpy('trackEvent');
    create = jasmine.createSpy('create');
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        // The real translations, not the storage's stand-in.
        ...db
          .providers()
          .filter(
            (provider) =>
              (provider as { provide?: unknown }).provide !== TranslateService,
          ),
        {
          provide: UIToast,
          useValue: {
            showInfoToast,
            showUndoToast,
            announceUndone: () => undefined,
          },
        },
        { provide: UIAlert, useValue: { showMessage } },
        { provide: ModalController, useValue: { create } },
        { provide: UIImage, useValue: { deleteRemovedPhotos } },
        { provide: TabletLayoutService, useValue: { tablet: () => false } },
        {
          provide: UIAnalytics,
          useValue: { trackEvent, trackContentImpression: () => undefined },
        },
        { provide: RequiredFields, useValue: { report } },
      ],
    });
    TestBed.overrideComponent(WaterFormComponent, {
      remove: { imports: [PhotoAddComponent] },
      add: { schemas: [CUSTOM_ELEMENTS_SCHEMA] },
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', {
      WATER_FORM_NEW: 'New water',
      WATER_FORM_EDIT: 'Edit water',
      WATER_TYPE_EMPIRICAL_WATER_GLACIAL: 'empirical water GLACIAL',
      PREPARATION_FORM_COPY_NAME: 'Copy of {{name}}',
      WATER_UNIT_PPM_SHORT: 'ppm',
      WATER_UNIT_SAY_PPM: 'ppm as calcium carbonate',
      WATER_FORM_HARDNESS_CALC:
        'Calculate from calcium and magnesium (=\u00a0{{value}})',
      WATER_FORM_HARDNESS_CALC_SAY:
        'Calculate from calcium and magnesium, gives {{value}}',
      WATER_SECTION: { WATER: { WATER_UNIT: { MG_L: 'mg/L', DH: '°dH' } } },
    });
    translate.use('en');
    db.values.set('WATER', [
      storedWater('a', {
        name: 'Tap',
        note: 'old',
        calcium: 12,
        attachments: ['a.jpg'],
      }),
      storedWater('b', { name: 'Glacial', finished: true }),
    ]);
    await TestBed.inject(UIWaterStorage).initializeStorage();
    // The store has read the collection.
    await Promise.resolve();
  });

  describe('a new water', () => {
    it('starts with the profiles: custom water, Third Wave Water, then the others', () => {
      show();

      expect(element().querySelector('[role="heading"]')?.textContent).toBe(
        'New water',
      );
      const groups = [...element().querySelectorAll('.presets')].map(
        (group) => group.querySelectorAll('button.preset').length,
      );
      expect(groups).toEqual([1, 6, 3]);
      const glacial = element().querySelectorAll('button.preset')[9];
      expect(glacial.textContent).toContain('empirical water GLACIAL');
      expect(glacial.textContent).toContain('TDS 70.2 ppm');
      // The packing pictures stay: the empirical waters show theirs.
      expect(glacial.querySelector('app-thumb')).not.toBeNull();
      expect(element().querySelector('ion-footer')).toBeNull();
      expect(trackEvent).toHaveBeenCalledWith('WATER', 'ADD');
    });

    it('fills in a profile and stores it with its minerals', async () => {
      show();
      form().pick(WATER_TYPES.EMPIRICAL_WATER_GLACIAL);
      fixture.detectChanges();
      expect(form().draft().name).toBe('empirical water GLACIAL');
      expect(form().draft().calcium).toBe('9.3');
      expect(element().querySelector('.presets')).toBeNull();

      await form().save();

      const added = stored()[2];
      expect(added.name).toBe('empirical water GLACIAL');
      expect(added.type).toBe(WATER_TYPES.EMPIRICAL_WATER_GLACIAL);
      expect([
        added.general_hardness,
        added.chloride,
        added.tds,
        added.note,
        added.calcium_type as string,
        added.tds_type as string,
        added.finished,
      ]).toEqual([
        34.6,
        6.9,
        70.2,
        'https://empiricalwater.com/',
        'MG_L',
        'PPM',
        false,
      ]);
      expect(added.config.uuid).toMatch(/.+/);
      expect(showInfoToast).toHaveBeenCalledOnceWith(
        'TOAST_WATER_ADDED_SUCCESSFULLY',
      );
      expect(trackEvent).toHaveBeenCalledWith('WATER', 'ADD_FINISH');
      expect(closed).toHaveBeenCalledOnceWith(true);
    });

    it('stores a custom water with what was typed, a decimal comma included', async () => {
      show();
      form().pick(null);
      fixture.detectChanges();
      expect(form().draft().name).toBe('');
      type({ name: 'Volvic', magnesium: '8,5', magnesium_type: 'MG_L' });

      await form().save();

      const added = stored()[2];
      expect([added.name, added.type, added.magnesium]).toEqual([
        'Volvic',
        WATER_TYPES.CUSTOM_WATER,
        8.5,
      ]);
      expect(added.magnesium_type as string).toBe('MG_L');
      expect(added.general_hardness).toBe(0);
    });

    it('stores nothing and asks for the name when it is missing', async () => {
      show();
      form().pick(null);
      fixture.detectChanges();
      type({ name: '   ' });

      await form().save();

      expect(stored().length).toBe(2);
      expect(report).toHaveBeenCalledTimes(1);
      expect(closed).not.toHaveBeenCalled();
    });

    it('stays open with one message when the water could not be saved', async () => {
      db.failingWrites.add('WATER');
      show();
      form().pick(null);
      type({ name: 'New' });

      await form().save();

      expect(stored().length).toBe(2);
      expect(TestBed.inject(WaterStore).entries().length).toBe(2);
      // The storage tells of it, so the form adds no message of its own.
      expect(
        (UIAlert.getInstance().showMessage as jasmine.Spy).calls.count() +
          showMessage.calls.count(),
      ).toBe(1);
      expect(showInfoToast).not.toHaveBeenCalled();
      expect(closed).not.toHaveBeenCalled();
      expect(form().draft().name).toBe('New');
    });
  });

  describe('an existing water', () => {
    it('shows its values with their units and names each field with its unit', () => {
      show({ water: entry('a') });

      expect(element().querySelector('[role="heading"]')?.textContent).toBe(
        'Edit water',
      );
      expect(element().querySelector('.presets')).toBeNull();
      expect(form().draft().calcium).toBe('12');
      const rows = form()
        .sections()
        .flatMap((section) => section.rows);
      expect(rows.map((row) => row.field)).toEqual([
        'general_hardness',
        'total_alkalinity',
        'tds',
        'calcium',
        'magnesium',
        'sodium',
        'potassium',
        'chloride',
        'sulfate',
      ]);
      expect(rows[2].unit).toBe('ppm');
      expect(rows[0].labelledBy).toBe(
        'water-form-general_hardness-label water-form-general_hardness-unit-text',
      );
      const unitText = element().querySelector(
        '#water-form-tds-unit-text',
      )?.textContent;
      expect(unitText).toBe('ppm');
      expect(trackEvent).toHaveBeenCalledWith('WATER', 'EDIT');
    });

    it('rewrites only what was changed and keeps the rest exactly as stored', async () => {
      // A value stored as text by an old version.
      db.values.set('WATER', [
        storedWater('a', {
          name: 'Tap',
          note: 'old',
          sodium: '6' as unknown as number,
          finished: true,
          attachments: ['a.jpg'],
        }),
      ]);
      await TestBed.inject(UIWaterStorage).initializeStorage();
      await Promise.resolve();
      show({ water: entry('a') });
      type({ name: 'Tap v2', magnesium: '12' });

      await form().save();

      const water = stored()[0];
      expect([water.name, water.magnesium, water.note]).toEqual([
        'Tap v2',
        12,
        'old',
      ]);
      expect(water.sodium as unknown).toBe('6');
      // Archiving is the menu's; editing keeps the archive mark.
      expect(water.finished).toBeTrue();
      expect(water.attachments).toEqual(['a.jpg']);
      expect(water.config.rev).toBe(1);
      expect(deleteRemovedPhotos).toHaveBeenCalledTimes(1);
      expect(showInfoToast).toHaveBeenCalledOnceWith(
        'TOAST_WATER_EDITED_SUCCESSFULLY',
      );
      expect(trackEvent).toHaveBeenCalledWith('WATER', 'EDIT_FINISH');
      expect(closed).toHaveBeenCalledOnceWith(true);
    });

    it('keeps the stored water when it could not be saved', async () => {
      show({ water: entry('a') });
      db.failingWrites.add('WATER');
      type({ name: 'Lost' });

      await form().save();

      expect(stored()[0].name).toBe('Tap');
      expect(entry('a').name).toBe('Tap');
      expect(deleteRemovedPhotos).not.toHaveBeenCalled();
      expect(closed).not.toHaveBeenCalled();
    });

    it('changes the unit of a value in a sheet', async () => {
      create.and.resolveTo({
        present: () => Promise.resolve(),
        onWillDismiss: () => Promise.resolve({ data: 'DH', role: CHOSEN_ROLE }),
      });
      show({ water: entry('a') });
      const hardness = form().sections()[0].rows[0];

      await form().chooseUnit(hardness);
      await form().chooseUnit(form().sections()[0].rows[2]);

      expect(create).toHaveBeenCalledTimes(1);
      expect(form().draft().general_hardness_type).toBe('DH');
      expect(form().sections()[0].rows[0].unit).toBe('°dH');
    });
  });

  describe('the hardness from calcium and magnesium (V4 K3)', () => {
    function button(): HTMLButtonElement | null {
      return element().querySelector('button.calc');
    }

    beforeEach(() => {
      show();
      form().pick(null);
      type({
        general_hardness: '150',
        general_hardness_type: 'PPM',
        calcium: '40',
        calcium_type: 'MG_L',
        magnesium: '12',
        magnesium_type: 'MG_L',
      });
      fixture.detectChanges();
    });

    it('is offered below the hardness once both minerals are there, and names its result', () => {
      expect(button()?.textContent?.trim()).toBe(
        'Calculate from calcium and magnesium (=\u00a0149\u00a0ppm)',
      );
      expect(button()?.getAttribute('aria-label')).toBe(
        'Calculate from calcium and magnesium, gives 149 ppm as calcium carbonate',
      );
      // Right below the field it writes.
      expect(
        button()?.closest('.bq-field-group')?.querySelector('ion-input')?.id,
      ).toBe('water-form-general_hardness');

      type({ magnesium: '' });
      fixture.detectChanges();
      expect(button()).toBeNull();
    });

    it('writes only the hardness and offers to take it back', async () => {
      const before = form().draft();
      showUndoToast.and.resolveTo(true);
      let written = '';
      showUndoToast.and.callFake(() => {
        written = form().draft().general_hardness;
        return Promise.resolve(true);
      });

      await form().takeCalculated();

      expect(written).toBe('149');
      expect(showUndoToast.calls.mostRecent().args[0]).toBe(
        'WATER_FORM_HARDNESS_TAKEN',
      );
      expect(form().draft()).toEqual(before);
    });

    it('keeps the value when Undo is not chosen, and then offers nothing', async () => {
      await form().takeCalculated();
      fixture.detectChanges();

      expect(form().draft().general_hardness).toBe('149');
      expect(form().draft().calcium).toBe('40');
      expect(button()).toBeNull();
    });
  });

  describe('a copy', () => {
    it('starts as "Copy of" the water without its photos and adds a water of its own', async () => {
      show({ copyOf: entry('a') });
      fixture.detectChanges();
      expect(element().querySelector('.presets')).toBeNull();
      expect(form().draft().name).toBe('Copy of Tap');
      expect(form().photos().attachments).toEqual([]);

      await form().save();

      expect(stored().length).toBe(3);
      const copy = stored()[2];
      expect([copy.name, copy.calcium, copy.note, copy.finished]).toEqual([
        'Copy of Tap',
        12,
        'old',
        false,
      ]);
      expect(copy.attachments).toEqual([]);
      expect(copy.config.uuid).not.toBe('a');
      expect(stored()[0].name).toBe('Tap');
    });
  });
});
