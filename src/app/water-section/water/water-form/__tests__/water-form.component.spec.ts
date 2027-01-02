import { CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';

import { ModalController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { Water } from '../../../../../classes/water/water';
import { PhotoAddComponent } from '../../../../../components/photo-add/photo-add.component';
import { CHOSEN_ROLE } from '../../../../../components/ui/choice-sheet/choice-sheet.component';
import { WATER_TYPES } from '../../../../../enums/water/waterTypes';
import { WATER_UNIT } from '../../../../../enums/water/waterUnit';
import { IWater } from '../../../../../interfaces/water/iWater';
import { RequiredFields } from '../../../../../services/a11y/required-fields.service';
import { TabletLayoutService } from '../../../../../services/tabletLayout/tablet-layout.service';
import { UIAlert } from '../../../../../services/uiAlert';
import { UIAnalytics } from '../../../../../services/uiAnalytics';
import { UIImage } from '../../../../../services/uiImage';
import { UIToast } from '../../../../../services/uiToast';
import { UIWaterStorage } from '../../../../../services/uiWaterStorage';
import { DeepReadonly } from '../../../../../stores/core/read-only';
import { WaterCommands } from '../../../../../stores/waters/water-commands';
import { WaterDraft } from '../../../../../stores/waters/water-form-rules';
import { WATER_PRESETS } from '../../../../../stores/waters/water-presets';
import { WaterStore } from '../../../../../stores/waters/water.store';
import { expectBreaksOnlyWhereNeeded } from '../../../../../test-utils/expect-breaks-only-where-needed';
import { MemoryDatabase } from '../../../../../test-utils/memory-database';
import { WaterFormComponent } from '../water-form.component';

/** The key the app stores for mg/l, not the value of the enum. */
const MG_L = 'MG_L' as WATER_UNIT;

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
  chooseUnit(group: object): Promise<void>;
  sections(): {
    unit: string;
    unitSaid: string;
    unitChoice: boolean;
    rows: { field: string; id: string; unit: string; unitSaid: string }[];
  }[];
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
  let deleteAddedPhotos: jasmine.Spy;
  let trackEvent: jasmine.Spy;
  let create: jasmine.Spy;
  let closed: jasmine.Spy;

  const stored = () => db.entries<IWater>('WATER');
  const entry = (uuid: string): DeepReadonly<IWater> =>
    TestBed.inject(WaterStore)
      .entries()
      .find((water) => water.config.uuid === uuid);

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  /** Until Ionic has drawn its elements, which places what they hold. */
  async function drawn(): Promise<void> {
    await Promise.all(
      [...element().querySelectorAll('ion-content, ion-item')].map((one) =>
        (
          one as HTMLElement & { componentOnReady?(): Promise<unknown> }
        ).componentOnReady?.(),
      ),
    );
  }

  const title = () =>
    element().querySelector('#water-form-title')?.textContent?.trim();
  const head = () => element().querySelector<HTMLElement>('app-detail-head');
  const field = (name: string) =>
    element().querySelector<HTMLInputElement>(
      `app-cell[id$="-${name}"] :is(input, textarea)`,
    );
  /** What names the field of `name`, in words. */
  const named = (name: string) =>
    field(name)
      .getAttribute('aria-labelledby')
      .split(' ')
      .map((id) => element().querySelector(`[id="${id}"]`).textContent.trim())
      .join(' ');

  function search(query: string): void {
    const profiles = fixture.debugElement.query(By.css('app-list-head'));
    profiles.triggerEventHandler('searched', query);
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
    deleteAddedPhotos = jasmine.createSpy('deleteAddedPhotos').and.resolveTo();
    trackEvent = jasmine.createSpy('trackEvent');
    create = jasmine.createSpy('create');
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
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
        {
          provide: UIImage,
          useValue: { deleteRemovedPhotos, deleteAddedPhotos },
        },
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
      ADD_WATER: 'Add water',
      WATER_FORM_FROM_PROFILE: 'Values from the template',
      WATER_FORM_MINERALS_HINT: 'mg/l is the same as ppm.',
      PREPARATION_LIST_BREWS_OTHER: '{{count}} brews',
      WATER_FORM_EDIT: 'Edit water',
      WATER_TYPE_EMPIRICAL_WATER_GLACIAL: 'empirical water GLACIAL',
      PREPARATION_FORM_COPY_NAME: 'Copy of {{name}}',
      WATER_UNIT_PPM_SHORT: 'ppm',
      WATER_UNIT_SAY_PPM: 'ppm as calcium carbonate',
      WATER_UNIT_SAY_MG_L: 'milligrams per litre',
      WATER_UNIT_SAY_DH: 'degrees of German hardness',
      WATER_UNIT_SAY_TDS: 'parts per million',
      WATER_FORM_UNIT_HARDNESS: 'Unit of the hardness',
      WATER_FORM_UNIT_HARDNESS_CHOICE_SCREEN_READER:
        'Unit of the hardness, {{unitName}}',
      WATER_FORM_PROFILE_SCREEN_READER:
        '{{profileName}}, General hardness {{generalHardness}}, Total alkalinity {{totalAlkalinity}}, Total dissolved solids {{dissolvedSolids}}',
      WATER_UNIT_PPM_HINT: 'Parts per million, as calcium carbonate',
      WATER_MINERALS: 'Minerals',
      WATER_MINERALS_IN: 'Minerals in {{unit}}',
      WATER_FORM_UNIT_MIXED: 'Differs per value',
      WATER_KH_ABOVE_SCA_IN: 'KH above the SCA recommendation ({{range}})',
      MILL_STATS_SAY_RANGE: '{{min}} to {{max}}',
      WATER_FORM_CONVERTED: 'Hardness converted',
      WATER_FORM_HARDNESS_CALC: 'Use hardness from Ca and Mg: {{value}}',
      WATER_FORM_HARDNESS_CALC_SAY: 'Use hardness from Ca and Mg: {{value}}',
      WATER_SECTION: {
        WATER: {
          GENERAL_HARDNESS: 'General hardness',
          TOTAL_ALKALINITY: 'Total alkalinity',
          TDS: 'Total dissolved solids',
          CALCIUM: 'Calcium',
          WATER_UNIT: {
            UNKNOWN: 'Unknown',
            PPM: 'ppm as CaCO3',
            MG_L: 'mg/L',
            DH: '°dH',
          },
        },
      },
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

      expect(title()).toBe('Add water');
      const groups = [...element().querySelectorAll('.presets')].map(
        (group) => group.querySelectorAll('button.preset').length,
      );
      expect(groups).toEqual([1, 6, 3]);
      const glacial = element().querySelectorAll('button.preset')[9];
      expect(glacial.textContent).toContain('empirical water GLACIAL');
      // Dissolved solids by their name, not "TDS".
      expect(glacial.textContent).toContain(
        'Total dissolved solids 70.2\u00a0ppm',
      );
      expect(glacial.textContent).not.toContain('TDS');
      // The packing pictures stay: the empirical waters show theirs.
      expect(glacial.querySelector('app-thumb')).not.toBeNull();
      // Small for lists (96 px), not the packing photo itself.
      expect(glacial.querySelector('app-thumb img')?.getAttribute('src')).toBe(
        'assets/img/water-presets/empirical-water-glacial.png',
      );
      expect(element().querySelector('ion-footer')).toBeNull();
      expect(trackEvent).toHaveBeenCalledWith('WATER', 'ADD');
    });

    it('names the profiles of a group without its maker, counts them and finds them by a word of the name', () => {
      TestBed.inject(TranslateService).setTranslation(
        'en',
        {
          WATER_TYPE_THIRD_WAVE_WATER_COLD_BREW_PROFILE:
            'Third Wave Water - Cold Brew Profile',
          WATER_TYPE_SHORT_THIRD_WAVE_WATER_COLD_BREW_PROFILE: 'Cold Brew',
          WATER_FORM_PROFILES_TWW: 'Third Wave Water',
          WATER_FORM_PROFILES_SAY: '{{group}}, {{count}} profiles',
        },
        true,
      );
      show();
      const heads = () =>
        [...element().querySelectorAll('app-group-head h2')].map((one) => [
          one.textContent?.trim(),
          one.getAttribute('aria-label'),
        ]);
      expect(heads()[0]).toEqual([
        'Third Wave Water 6',
        'Third Wave Water, 6 profiles',
      ]);
      const cold = element().querySelectorAll('button.preset')[5];
      expect(cold.querySelector('.preset-name')?.textContent).toBe('Cold Brew');
      // Its group names the maker.
      expect(cold.querySelector('.visually-hidden')?.textContent).toBe(
        'Cold Brew, General hardness 180 milligrams per litre, Total alkalinity 180 milligrams per litre, Total dissolved solids 220 parts per million',
      );

      search('glac');
      fixture.detectChanges();
      expect(element().querySelectorAll('button.preset').length).toBe(2);
      search('xyz');
      fixture.detectChanges();
      // Custom water stays, and the search can be taken out again.
      expect(element().querySelectorAll('button.preset').length).toBe(1);
      element().querySelector<HTMLElement>('app-empty-state button').click();
      fixture.detectChanges();
      expect(element().querySelectorAll('button.preset').length).toBe(10);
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
      // The units of the language: in English ppm, minerals in mg/l.
      expect(form().draft().general_hardness_type).toBe('PPM');
      expect(form().draft().sodium_type).toBe('MG_L');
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
    it('deletes the files of photos added in it only once it goes away', async () => {
      show({ water: entry('a') });
      const photos = element().querySelector<HTMLElement & { data?: Water }>(
        'photo-add',
      )?.data;

      // A tab change keeps the form, which may still be saved with its photos.
      expect(await fixture.componentInstance.confirmLeave()).toBeTrue();
      expect(deleteAddedPhotos).not.toHaveBeenCalled();

      fixture.destroy();
      expect(deleteAddedPhotos).toHaveBeenCalledOnceWith(photos);
    });

    it('deletes the files of photos added in it when it takes another water', () => {
      show({ water: entry('a') });
      const photos = element().querySelector<HTMLElement & { data?: Water }>(
        'photo-add',
      )?.data;

      fixture.componentRef.setInput('water', undefined);
      fixture.detectChanges();

      expect(deleteAddedPhotos).toHaveBeenCalledOnceWith(photos);
    });

    it('shows its values with their units and names each field with its unit', async () => {
      show({ water: entry('a') });

      expect(title()).toBe('Edit water');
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
      // Each field is named with its unit in words, with and without a value.
      expect(named('tds')).toBe('Total dissolved solids parts per million');
      // Stored without a unit, as 8.x did: in mg/l.
      expect(named('calcium')).toBe('Calcium milligrams per litre');
      type({ tds: '150' });
      fixture.detectChanges();
      expect(named('tds')).toBe('Total dissolved solids parts per million');
      expect(
        field('tds').closest('app-cell').querySelector('.unit')?.textContent,
      ).toBe('ppm');
      // One field chooses the unit of the hardness, said with what it chooses; the
      // minerals stay in their unit, named in their heading.
      expect(form().sections()[0].unitSaid).toBe(
        'Unit of the hardness, Unknown',
      );
      expect(element().querySelectorAll('.bq-pick').length).toBe(1);
      expect(form().sections()[1].unitChoice).toBeFalse();
      expect(element().querySelector('.same')?.textContent).toBe(
        'mg/l is the same as ppm.',
      );
      expect(trackEvent).toHaveBeenCalledWith('WATER', 'EDIT');
    });

    it('breaks the range of the SCA hint only where it does not fit and hyphenates no word', async () => {
      show({ water: entry('a') });
      type({ total_alkalinity: '125', total_alkalinity_type: 'PPM' });
      fixture.detectChanges();
      await drawn();
      const hint = element().querySelector<HTMLElement>('.hint');
      expectBreaksOnlyWhereNeeded(hint.querySelector('.range'));
      expect(getComputedStyle(hint).hyphens).toBe('manual');
    });

    describe('its head', () => {
      const thumb = () => {
        const shown = head().querySelector('app-thumb');
        return shown.querySelector('async-image')
          ? 'photo'
          : (shown.querySelector('img')?.getAttribute('src') ??
              shown.querySelector<HTMLElement & { name?: string }>('ion-icon')
                ?.name);
      };
      const line = () => head().querySelector('p.lines')?.textContent?.trim();
      const headName = () => head().querySelector('h2').textContent.trim();

      it('follows the name and says how many brews a change touches', () => {
        show({ water: entry('a') });
        expect(headName()).toBe('Tap');
        expect(line()).toBe('0 brews');
        type({ name: 'Tap v2' });
        fixture.detectChanges();
        expect(headName()).toBe('Tap v2');
        // Without a name the one before stands in, quiet.
        type({ name: ' ' });
        fixture.detectChanges();
        expect(headName()).toBe('Tap');
        expect(head().classList).toContain('quiet');
      });

      it('shows a photo at once as it is added or taken off', () => {
        show({ water: entry('a') });
        expect(thumb()).toBe('photo');
        // The field of photos is left out here; this is what it tells.
        const change = (paths: string[]) => {
          const photos = fixture.debugElement.query(By.css('photo-add'));
          photos.triggerEventHandler('changed', paths);
          fixture.detectChanges();
        };
        change([]);
        expect(thumb()).toBe('beanconqueror-nodo-droplet');
        change(['b.jpg']);
        expect(thumb()).toBe('photo');
      });

      it('has the pack of the profile a new water starts from, and none for a custom one', () => {
        show();
        form().pick(WATER_TYPES.EMPIRICAL_WATER_GLACIAL);
        fixture.detectChanges();
        expect(thumb()).toBe(
          'assets/img/water-presets/empirical-water-glacial.png',
        );
        expect(line()).toBe('Values from the template');

        show();
        form().pick(null);
        fixture.detectChanges();
        expect(head()).toBeNull();
      });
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

    it('writes only what was changed in it, so what was stored elsewhere since it opened stays', async () => {
      show({ water: entry('a') });
      type({ name: 'Tap v2' });
      const commands = TestBed.inject(WaterCommands);
      await commands.addPhotos('a', ['new.jpg']);
      await commands.archive('a');

      await form().save();

      const { name, calcium, attachments, finished } = stored()[0];
      expect({ name, calcium, attachments, finished }).toEqual({
        name: 'Tap v2',
        calcium: 12,
        attachments: ['new.jpg', 'a.jpg'],
        finished: true,
      });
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

    it('changes the unit of a whole group in one sheet, naming each unit in words', async () => {
      create.and.resolveTo({
        present: () => Promise.resolve(),
        onWillDismiss: () => Promise.resolve({ data: 'DH', role: CHOSEN_ROLE }),
      });
      show({ water: entry('a') });

      await form().chooseUnit(form().sections()[0]);

      expect(create).toHaveBeenCalledTimes(1);
      const props = (
        create.calls.mostRecent().args[0] as {
          componentProps: {
            title: string;
            options: { value: string; hint?: string }[];
          };
        }
      ).componentProps;
      expect(props.title).toBe('Unit of the hardness');
      // The name of the unit has "ppm" already.
      expect(props.options.find(({ value }) => value === 'PPM')?.hint).toBe(
        'Parts per million, as calcium carbonate',
      );
      expect(props.options.find((one) => one.value === 'MG_L')?.hint).toBe(
        'milligrams per litre',
      );
      expect(form().draft().general_hardness_type).toBe('DH');
      expect(form().draft().total_alkalinity_type).toBe('DH');
      expect(form().draft().calcium_type).toBe('MG_L');
      expect(form().sections()[0].unit).toBe('°dH');
      fixture.detectChanges();
      expect(named('total_alkalinity')).toBe(
        'Total alkalinity degrees of German hardness',
      );
    });

    describe('changing the unit of the hardness', () => {
      let units: string[];

      /** Chooses each of `keys` in the sheet, one after the other. */
      async function choose(...keys: string[]): Promise<void> {
        for (const key of keys) {
          units = [key];
          await form().chooseUnit(form().sections()[0]);
        }
      }

      function hardness(): string[] {
        const draft = form().draft();
        return [
          draft.general_hardness,
          draft.general_hardness_type,
          draft.total_alkalinity,
          draft.total_alkalinity_type,
        ];
      }

      beforeEach(() => {
        create.and.callFake(() =>
          Promise.resolve({
            present: () => Promise.resolve(),
            onWillDismiss: () =>
              Promise.resolve({ data: units[0], role: CHOSEN_ROLE }),
          }),
        );
        show({
          water: storedWater('h', {
            name: 'Hard',
            general_hardness: 8.5,
            general_hardness_type: 'DH' as WATER_UNIT,
            total_alkalinity: 5,
            total_alkalinity_type: 'DH' as WATER_UNIT,
            calcium: 40,
            calcium_type: MG_L,
            tds: 150,
          }),
        });
      });

      it('converts the numbers, says them and leaves the focus on the unit', async () => {
        await choose('PPM');

        expect(hardness()).toEqual(['152', 'PPM', '89', 'PPM']);
        expect(form().draft().calcium).toBe('40');
        expect(form().draft().tds).toBe('150');
        const [message, , options] = showUndoToast.calls.mostRecent().args as [
          string,
          unknown,
          { said: string },
        ];
        expect(message).toBe('WATER_FORM_CONVERTED');
        expect(options.said).toBe(
          'Hardness converted, General hardness 152 ppm as calcium carbonate, Total alkalinity 89 ppm as calcium carbonate',
        );
        expect(document.activeElement).toBe(
          element().querySelector('.bq-pick'),
        );
      });

      it('brings the converted values into view, clear of the message about them', async () => {
        const scroll = spyOn(Element.prototype, 'scrollIntoView');
        // A part that an earlier test left behind may still scroll.
        const scrolled = () =>
          scroll.calls
            .all()
            .map(({ object }) => object as Element)
            .filter((part) => element().contains(part));
        await choose('PPM');
        await fixture.whenStable();

        const last = field('total_alkalinity').closest('app-cell');
        // The focus is on the unit, which stays in sight in any case.
        const unit = element().querySelector('.bq-pick .bq-pick-value');
        expect(scrolled()).toEqual([last, unit]);
        expect(
          parseFloat(getComputedStyle(last).scrollMarginBlockEnd),
        ).toBeGreaterThan(90);

        // Nothing was converted: nothing moves.
        await choose('PPM');
        await fixture.whenStable();
        expect(scrolled().length).toBe(2);
      });

      it('shows the typed text again in the unit it was typed in', async () => {
        await choose('PPM', 'MMOL_L', 'DH');
        expect(hardness()).toEqual(['8.5', 'DH', '5', 'DH']);
      });

      it('takes only the numbers back on Undo and keeps the new unit', async () => {
        showUndoToast.and.resolveTo(true);
        await choose('PPM');
        expect(hardness()).toEqual(['8.5', 'PPM', '5', 'PPM']);

        // From here on 8.5 ppm is what counts.
        showUndoToast.and.resolveTo(false);
        await choose('MMOL_L');
        expect(form().draft().general_hardness).toBe('0.08');
      });

      it('keeps what was typed since on Undo', async () => {
        showUndoToast.and.callFake(() => {
          type({ general_hardness: '160' });
          return Promise.resolve(true);
        });
        await choose('PPM');
        expect(hardness()).toEqual(['160', 'PPM', '5', 'PPM']);
      });

      it('tells nothing where no number changed', async () => {
        await choose('UNKNOWN');
        expect(hardness()).toEqual(['8.5', 'UNKNOWN', '5', 'UNKNOWN']);
        await choose('MG_L', 'PPM');
        expect(hardness()).toEqual(['8.5', 'PPM', '5', 'PPM']);
        expect(showUndoToast).not.toHaveBeenCalled();
      });

      it('gives the SCA recommendation in the unit of the water', async () => {
        fixture.detectChanges();
        expect(element().querySelector('.hint .range')?.textContent).toBe(
          '(2.2–4.2\u00a0°dH)',
        );
        await choose('PPM');
        fixture.detectChanges();
        expect(element().querySelector('.hint .range')?.textContent).toBe(
          '(40–75\u00a0ppm)',
        );
      });
    });

    it('heads the minerals with their unit, "Minerals · mg/L", and offers no unit for them', () => {
      show({ water: entry('a') });
      type({
        calcium_type: 'MG_L',
        magnesium_type: 'MG_L',
        sodium_type: 'MG_L',
        potassium_type: 'MG_L',
        chloride_type: 'MG_L',
        sulfate_type: 'MG_L',
      });
      fixture.detectChanges();
      const heading = element().querySelector('[id$="-minerals-title"]');
      const shown = () =>
        heading.querySelector('span[aria-hidden]')?.textContent;
      expect(shown()).toBe('Minerals · mg/L');
      expect(heading.querySelector('.visually-hidden')?.textContent).toBe(
        'Minerals in milligrams per litre',
      );

      // A stored value in another unit keeps it, shown at its field.
      type({ calcium_type: 'PPM' });
      fixture.detectChanges();
      expect(shown()).toBe('Minerals');
      expect(form().sections()[1].rows[0].unit).toBe('ppm');
    });

    it('reads minerals stored without a unit in mg/l: heading, calculator and the unit a changed one is saved in', async () => {
      // As 8.x stored every water: each mineral unit "UNKNOWN".
      expect(stored()[0].calcium_type as string).toBe('UNKNOWN');
      show({ water: entry('a') });
      type({ magnesium: '12', general_hardness_type: 'PPM' });
      fixture.detectChanges();
      const heading = element().querySelector('[id$="-minerals-title"]');
      const shown = () =>
        heading.querySelector('span[aria-hidden]')?.textContent;
      expect(shown()).toBe('Minerals\u00a0· mg/L');
      expect(form().sections()[1].rows[0].unit).toBe('mg/L');
      expect(element().querySelector('button.calc')).not.toBeNull();

      await form().save();

      const water = stored()[0];
      expect(water.magnesium_type as string).toBe('MG_L');
      // Unchanged, the stored unit stays as it was.
      expect(water.calcium_type as string).toBe('UNKNOWN');
    });

    it('says where the units of a group differ, and keeps each until one is chosen', () => {
      show({ water: entry('a') });
      type({ general_hardness_type: 'PPM', total_alkalinity_type: 'DH' });
      expect(form().sections()[0].unit).toBe('Differs per value');
      expect(form().sections()[0].rows[0].unit).toBe('ppm');
      expect(form().sections()[0].rows[1].unit).toBe('°dH');
    });

    it('tells below the alkalinity where it is outside the SCA recommendation, and says it with the field', async () => {
      show({ water: entry('a') });
      type({ total_alkalinity: '125', total_alkalinity_type: 'PPM' });
      fixture.detectChanges();
      const hint = element().querySelector<HTMLElement>('.hint');
      const shown = hint?.querySelector('span[aria-hidden]');
      expect(shown?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
        'KH above the SCA recommendation (40–75 ppm)',
      );
      expect(hint?.querySelector('.visually-hidden')?.textContent).toBe(
        'KH above the SCA recommendation (40 to 75 ppm as calcium carbonate)',
      );
      // The range is apart, to stay on one line.
      expect(hint.querySelector('.range').textContent).toBe('(40–75\u00a0ppm)');
      const described = () =>
        field('total_alkalinity').getAttribute('aria-describedby');
      expect(described()).toBe(hint.id);

      type({ total_alkalinity: '60' });
      fixture.detectChanges();
      expect(element().querySelector('.hint')).toBeNull();
      expect(described()).toBeNull();
    });
  });

  describe('the hardness from calcium and magnesium', () => {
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

    it('is offered below the values once both minerals are there, and names its result', () => {
      expect(button()?.querySelector('[aria-hidden]')?.textContent).toBe(
        'Use hardness from Ca and Mg: 149\u00a0ppm',
      );
      expect(button()?.querySelector('.visually-hidden')?.textContent).toBe(
        'Use hardness from Ca and Mg: 149 ppm as calcium carbonate',
      );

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

    it('gives the focus to the hardness and moves the page only as far as that is out of sight', async () => {
      // Only what is on the page takes the focus.
      document.body.append(element());
      await drawn();
      const cell = field('general_hardness').closest<HTMLElement>('app-cell');
      const moved = spyOn(cell, 'scrollIntoView');

      await form().takeCalculated();
      fixture.detectChanges();
      await drawn();

      expect(document.activeElement).toBe(cell.querySelector('input'));
      expect(moved).toHaveBeenCalledOnceWith({ block: 'nearest' });
      element().remove();
    });

    it('keeps the value when Undo is not chosen, and then offers nothing', async () => {
      await form().takeCalculated();
      fixture.detectChanges();

      expect(form().draft().general_hardness).toBe('149');
      expect(form().draft().calcium).toBe('40');
      expect(button()).toBeNull();
    });

    it('leaves the room of its button, so nothing below moves as it goes', async () => {
      document.body.append(element());
      await drawn();
      const top = (part: Element) => part.getBoundingClientRect().top;
      const note = () =>
        top(element().querySelector('[id$="-note-title"]')) -
        top(field('calcium'));
      const before = note();
      await form().takeCalculated();
      fixture.detectChanges();

      expect(button()).toBeNull();
      expect(note()).toBeCloseTo(before, 0);
      element().remove();
    });

    it('calculates a hardness in mg/l like ppm and names the unit', () => {
      type({ general_hardness_type: 'MG_L' });
      fixture.detectChanges();

      expect(button()?.querySelector('[aria-hidden]')?.textContent).toBe(
        'Use hardness from Ca and Mg: 149\u00a0mg/L',
      );
      expect(button()?.querySelector('.visually-hidden')?.textContent).toBe(
        'Use hardness from Ca and Mg: 149 milligrams per litre',
      );
    });

    it('takes a hardness without a unit in mg/l, and Undo restores value and unit', async () => {
      show({
        water: storedWater('c', {
          name: 'Old',
          general_hardness: 150,
          calcium: 40,
          calcium_type: MG_L,
          magnesium: 12,
          magnesium_type: MG_L,
        }),
      });
      expect(form().draft().general_hardness_type).toBe('UNKNOWN');
      expect(button()?.querySelector('.visually-hidden')?.textContent).toBe(
        'Use hardness from Ca and Mg: 149 milligrams per litre',
      );
      let written: string[] = [];
      showUndoToast.and.callFake(() => {
        const draft = form().draft();
        written = [draft.general_hardness, draft.general_hardness_type];
        return Promise.resolve(true);
      });

      await form().takeCalculated();

      expect(written).toEqual(['149', 'MG_L']);
      expect(showUndoToast.calls.mostRecent().args[1]).toEqual({
        value: '149\u00a0mg/L',
      });
      expect([
        form().draft().general_hardness,
        form().draft().general_hardness_type,
      ]).toEqual(['150', 'UNKNOWN']);
    });

    it('is not offered for any profile of a maker, whose hardness is given', () => {
      for (const preset of WATER_PRESETS) {
        show();
        form().pick(preset.type);
        type({ general_hardness: '1' });
        fixture.detectChanges();
        expect(button()).withContext(preset.type).toBeNull();
      }
      show({
        water: storedWater('tww', {
          name: 'TWW',
          type: WATER_TYPES.THIRD_WAVE_WATER_CLASSIC_LIGHT_ROAST_PROFILE,
          general_hardness: 220,
          calcium: 45,
          calcium_type: MG_L,
          magnesium: 95,
          magnesium_type: MG_L,
          general_hardness_type: MG_L,
        }),
      });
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
