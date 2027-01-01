import { CUSTOM_ELEMENTS_SCHEMA, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';

import { IonModalToken, ModalController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import en from '../../../../assets/i18n/en.json';
import { BluetoothTypes } from '../../../../classes/devices/types';
import { PreparationDeviceType } from '../../../../classes/preparationDevice';
import { Settings } from '../../../../classes/settings/settings';
import { PhotoAddComponent } from '../../../../components/photo-add/photo-add.component';
import { ChoiceMultiSheetComponent } from '../../../../components/ui/choice-multi-sheet/choice-multi-sheet.component';
import {
  ChoiceSheetComponent,
  CHOSEN_ROLE,
} from '../../../../components/ui/choice-sheet/choice-sheet.component';
import { QuestionSheetComponent } from '../../../../components/ui/question-sheet/question-sheet.component';
import { ThumbComponent } from '../../../../components/ui/thumb/thumb.component';
import { PREPARATION_STYLE_TYPE } from '../../../../enums/preparations/preparationStyleTypes';
import { PREPARATION_TYPES } from '../../../../enums/preparations/preparationTypes';
import { IPreparation } from '../../../../interfaces/preparation/iPreparation';
import { RequiredFields } from '../../../../services/a11y/required-fields.service';
import { TabletLayoutService } from '../../../../services/tabletLayout/tablet-layout.service';
import { UIAlert } from '../../../../services/uiAlert';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIImage } from '../../../../services/uiImage';
import { UIPreparationHelper } from '../../../../services/uiPreparationHelper';
import { UIToast } from '../../../../services/uiToast';
import { BrewUsageStore } from '../../../../stores/brews/brew-usage.store';
import { storedPreparation } from '../../../../stores/preparations/__tests__/preparation-fixtures';
import { PreparationCommands } from '../../../../stores/preparations/preparation-commands';
import { PreparationDraft } from '../../../../stores/preparations/preparation-form-rules';
import { PreparationStore } from '../../../../stores/preparations/preparation.store';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { PreparationAddComponent } from '../../preparation-add/preparation-add.component';
import { PreparationToolsComponent } from '../../preparation-tools/preparation-tools.component';
import { PreparationFormComponent } from '../preparation-form.component';

const tool = (name: string, uuid: string, archived = false) => ({
  name,
  archived,
  config: { uuid, unix_timestamp: 1 },
});

describe('PreparationFormComponent', () => {
  let fixture: ComponentFixture<PreparationFormComponent>;
  let create: jasmine.Spy;
  let modalDismiss: jasmine.Spy;
  let trackEvent: jasmine.Spy;
  let storedBrewsOf: jasmine.Spy;
  let showNoteToast: jasmine.Spy;
  let closeToast: jasmine.Spy;
  let entries: ReturnType<typeof signal<IPreparation[]>>;
  let settings: Settings;
  let helper: Record<string, unknown>;
  /** Beside the list, in no modal. */
  let inPane: boolean;

  const element = () => fixture.nativeElement as HTMLElement;
  const text = (selector: string) =>
    element().querySelector(selector)?.textContent?.trim();
  const form = () =>
    fixture.componentInstance as unknown as {
      draft: () => PreparationDraft;
      close(): Promise<void>;
    };

  function show(props: Record<string, unknown>): void {
    fixture = TestBed.createComponent(PreparationFormComponent);
    for (const [key, value] of Object.entries(props)) {
      fixture.componentRef.setInput(key, value);
    }
    fixture.detectChanges();
  }

  function sheetAnswers(data: unknown, role = CHOSEN_ROLE): void {
    create.and.resolveTo({
      present: () => Promise.resolve(),
      onWillDismiss: () => Promise.resolve({ data, role }),
    });
  }

  async function click(selector: string): Promise<void> {
    element().querySelector<HTMLElement>(selector)?.click();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  /** The labels of the rows and blocks in the order shown. */
  function order(): string[] {
    return [
      ...element().querySelectorAll<HTMLElement>(
        '#preparation-form-type, photo-add, app-cell .label, .bq-form-sheet h2',
      ),
    ].map(
      (node) =>
        node.getAttribute('aria-label')?.split(',')[0] ??
        (node.matches('photo-add')
          ? 'photos'
          : (node.textContent?.replace('*', '').trim() ?? '')),
    );
  }

  /** Fills in a field of words. */
  function type(field: 'name' | 'note', value: string): void {
    const { prepForm } = fixture.componentInstance as unknown as {
      prepForm: Record<string, () => { value: { set(text: string): void } }>;
    };
    prepForm[field]().value.set(value);
    fixture.detectChanges();
  }

  const save = () =>
    (fixture.componentInstance as unknown as { save(): Promise<void> }).save();

  /** Takes what the form stores, which is then in the store. */
  function storing(): { edit: jasmine.Spy; add: jasmine.Spy } {
    const edit = jasmine.createSpy('edit').and.resolveTo(true);
    const add = jasmine
      .createSpy('add')
      .and.callFake((added: IPreparation) =>
        Promise.resolve(added.config.uuid || 'added'),
      );
    Object.assign(TestBed.inject(PreparationCommands), { edit, add });
    Object.assign(TestBed.inject(UIImage), {
      deleteRemovedPhotos: () => Promise.resolve(),
    });
    Object.assign(TestBed.inject(UIToast), {
      showInfoToast: () => Promise.resolve(),
    });
    Object.assign(TestBed.inject(UIAnalytics), {
      trackContentImpression: () => undefined,
    });
    return { edit, add };
  }

  beforeEach(() => {
    create = jasmine.createSpy('create');
    modalDismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    trackEvent = jasmine.createSpy('trackEvent');
    showNoteToast = jasmine.createSpy('showNoteToast').and.resolveTo();
    closeToast = jasmine.createSpy('closeToast');
    settings = new Settings();
    helper = {};
    inPane = false;
    storedBrewsOf = jasmine.createSpy('storedBrewsOf').and.returnValue([]);
    entries = signal([
      storedPreparation('v60', {
        name: 'V60 02',
        type: PREPARATION_TYPES.V60,
        note: 'Rinse the paper',
        tools: [tool('Paper', 't1'), tool('Cloth', 't2', true)],
      }),
      storedPreparation('kalita', {
        name: 'Kalita',
        type: PREPARATION_TYPES.KALITA_WAVE,
        tools: [tool('Melodrip', 't3')],
      }),
      storedPreparation('sanremo', {
        name: 'Espresso Sanremo',
        type: PREPARATION_TYPES.SANREMO_YOU,
        connectedPreparationDevice: {
          type: 'SANREMO_YOU',
          url: 'http://you',
          customParams: {},
        } as never,
      }),
    ]);
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: ModalController, useValue: { create } },
        {
          provide: IonModalToken,
          useFactory: () =>
            inPane
              ? null
              : {
                  dismiss: modalDismiss,
                  addEventListener: () => undefined,
                },
        },
        { provide: TabletLayoutService, useValue: { tablet: () => false } },
        { provide: PreparationStore, useValue: { entries } },
        { provide: PreparationCommands, useValue: {} },
        {
          provide: SettingsStore,
          useValue: { settings: () => settings },
        },
        { provide: BrewUsageStore, useValue: { storedBrewsOf } },
        { provide: UIPreparationHelper, useValue: helper },
        {
          provide: UIImage,
          useValue: { deleteAddedPhotos: () => Promise.resolve() },
        },
        { provide: UIToast, useValue: { showNoteToast, closeToast } },
        { provide: UIAlert, useValue: {} },
        { provide: RequiredFields, useValue: {} },
        { provide: UIAnalytics, useValue: { trackEvent } },
      ],
    });
    TestBed.overrideComponent(PreparationFormComponent, {
      remove: { imports: [PhotoAddComponent] },
      add: { schemas: [CUSTOM_ELEMENTS_SCHEMA] },
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.use('en');
  });

  describe('stores', () => {
    it('a new method with all that was filled in', async () => {
      const { add } = storing();
      show({ type: PREPARATION_TYPES.ORIGAMI });
      type('name', '  Origami for two ');
      type('note', 'Rinse twice');
      await click('app-multi-chip-group [aria-label="Add Melodrip"]');
      sheetAnswers(PREPARATION_STYLE_TYPE.FULL_IMMERSION);
      await click('#preparation-form-style');

      await save();

      const [added] = add.calls.mostRecent().args as [IPreparation];
      expect(added).toEqual(
        jasmine.objectContaining({
          name: 'Origami for two',
          note: 'Rinse twice',
          type: PREPARATION_TYPES.ORIGAMI,
          style_type: PREPARATION_STYLE_TYPE.FULL_IMMERSION,
          finished: false,
          use_custom_parameters: true,
          attachments: [],
        }),
      );
      expect(added.tools.map(({ name, archived }) => [name, archived])).toEqual(
        [['Melodrip', false]],
      );
      expect(
        Object.entries(added.manage_parameters)
          .filter(([, on]) => on === true)
          .map(([key]) => key)
          .sort(),
      ).toEqual([
        'bean_type',
        'brew_quantity',
        'brew_temperature',
        'brew_time',
        'grind_size',
        'grind_weight',
        'method_of_preparation',
        'mill',
        'note',
        'rating',
      ]);
      expect(modalDismiss).toHaveBeenCalledOnceWith(undefined, 'saved');
    });

    it('an edited method with what was changed and all else as it was, old values too', async () => {
      const { edit } = storing();
      entries.update(([v60, ...rest]) => [
        // As older versions have stored it.
        {
          ...v60,
          note: null,
          style_type: undefined,
          newer: { kept: true },
        } as IPreparation,
        ...rest,
      ]);
      const before = structuredClone(entries()[0]);
      show({ preparation: entries()[0] });
      type('name', 'V60 03');

      await save();

      expect(edit).toHaveBeenCalledTimes(1);
      const [saved] = edit.calls.mostRecent().args as [IPreparation];
      expect(saved).toEqual({
        ...before,
        name: 'V60 03',
        style_type: PREPARATION_STYLE_TYPE.POUR_OVER,
      });
    });

    it('a copy as a new method without the machine, and leaves the method alone', async () => {
      const { add, edit } = storing();
      const before = structuredClone(entries()[2]);
      show({ copyOf: entries()[2] });

      await save();

      const [added] = add.calls.mostRecent().args as [IPreparation];
      expect(added.name).toBe('Copy of Espresso Sanremo');
      expect(added.config.uuid).not.toBe('sanremo');
      expect(added.connectedPreparationDevice.type).toBe(
        PreparationDeviceType.NONE,
      );
      expect(added.manage_parameters).toEqual(before.manage_parameters);
      expect(edit).not.toHaveBeenCalled();
      expect(entries()[2]).toEqual(before);
    });
  });

  describe('of a new method', () => {
    it('is "Add method" with type and style first and asks what it records', () => {
      show({ type: PREPARATION_TYPES.V60 });

      expect(text('h1')).toBe('Add preparation');
      expect(order()).toEqual([
        'Preparation',
        'Type',
        'photos',
        'Name',
        'Accessories',
        'What do you record?',
        'Note',
      ]);
      expect(
        element()
          .querySelector('#preparation-form-type')
          ?.getAttribute('aria-label'),
      ).toBe('Type, V60');
      expect(trackEvent).toHaveBeenCalledWith('PREPARATION', 'ADD_TYPE');
    });

    it('names each preset with the number of its fields, the essentials chosen', () => {
      show({ type: PREPARATION_TYPES.V60 });
      const radios = [...element().querySelectorAll('ion-radio')];

      // Bean and method count, as everywhere a number of fields shows.
      expect(radios.map((radio) => radio.getAttribute('aria-label'))).toEqual([
        'The essentials, 10 fields',
        'To brew again, 15 fields',
        'Measure everything, 24 fields',
        // The first drip of the template is none of a filter without own fields.
        'As template, 13 fields',
      ]);
      expect(form().draft().preset).toBe('minimal');
    });

    const overview = () =>
      element().querySelector<HTMLElement>('#preparation-form-overview');
    const setPreset = (preset: string) =>
      (
        fixture.componentInstance as unknown as {
          setPreset(preset: string): Promise<void>;
        }
      ).setPreset(preset);

    it('tells below all presets what a new brew takes over, and moves none of them with the choice', async () => {
      settings.manage_parameters.set_last_coffee_brew = true;
      show({ type: PREPARATION_TYPES.V60 });
      const before = [...element().querySelectorAll('ion-radio')];

      expect(overview()?.closest('ion-radio-group')).toBeNull();
      expect(overview()?.getAttribute('aria-label')).toBe(
        'Fields and hints, 7 of them prefilled',
      );
      expect(overview()?.getAttribute('aria-haspopup')).toBe('dialog');
      expect(before.at(-1)?.compareDocumentPosition(overview())).toBe(
        Node.DOCUMENT_POSITION_FOLLOWING,
      );

      // The line below the last one runs across the card, above what belongs to the chosen one.
      const input = () => element().querySelector('ion-radio-group > input');
      for (let frame = 0; frame < 30 && !input(); frame++) {
        await new Promise((resolve) => requestAnimationFrame(resolve));
      }
      // Ionic adds it behind the rows.
      expect(input()).not.toBeNull();
      expect(
        [...element().querySelectorAll('.presets ion-item')].map(
          (item) =>
            getComputedStyle(item).getPropertyValue('--inner-border-width') ===
            '0 0 1px',
        ),
      ).toEqual([true, true, true, false]);

      await setPreset('template');
      fixture.detectChanges();

      expect([...element().querySelectorAll('ion-radio')]).toEqual(before);
      expect(form().draft().preset).toBe('template');
    });

    it('keeps the section of accessories as high where the page cannot scroll by what goes', async () => {
      show({ type: PREPARATION_TYPES.ORIGAMI });
      const section = element().querySelector<HTMLElement>(
        '[aria-labelledby=preparation-form-tools-title]',
      );
      // Ionic shows the content some frames later.
      for (let frame = 0; frame < 60 && !section.offsetHeight; frame++) {
        await new Promise(requestAnimationFrame);
      }
      const before = section.offsetHeight;
      expect(before).toBeGreaterThan(0);

      await click('app-multi-chip-group [aria-label="Add Melodrip"]');

      expect(element().querySelector('.quiet')).toBeNull();
      expect(getComputedStyle(section).minHeight).toBe(`${before}px`);
    });

    it('names up to three prefilled fields and counts more', async () => {
      const prefill = (...names: string[]) => {
        helper.editCustomParameters = (
          _shown: unknown,
          adding: {
            manage_parameters: Record<string, boolean>;
            default_last_coffee_parameters: Record<string, boolean>;
          },
        ) => {
          adding.manage_parameters.set_last_coffee_brew = true;
          for (const key of Object.keys(
            adding.default_last_coffee_parameters,
          )) {
            adding.default_last_coffee_parameters[key] = names.includes(key);
          }
          return Promise.resolve();
        };
      };
      show({ type: PREPARATION_TYPES.V60 });
      expect(text('#preparation-form-overview .description')).toBe(
        'Nothing prefilled',
      );

      prefill('mill', 'grind_size', 'brew_time');
      await click('#preparation-form-overview');
      expect(text('#preparation-form-overview .description')).toBe(
        'Prefilled: Grinder, Grind Setting, Brew time',
      );

      prefill('mill', 'grind_size', 'brew_time', 'brew_quantity');
      await click('#preparation-form-overview');
      expect(text('#preparation-form-overview .description')).toBe(
        '4 of them prefilled',
      );
    });

    it('opens the fields of the new method and takes what was changed there', async () => {
      const editCustomParameters = jasmine
        .createSpy('editCustomParameters')
        .and.callFake(
          (
            _shown: unknown,
            adding: { manage_parameters: { tds: boolean } },
          ) => {
            adding.manage_parameters.tds = true;
            return Promise.resolve();
          },
        );
      helper.editCustomParameters = editCustomParameters;
      show({ type: PREPARATION_TYPES.V60 });

      await click('#preparation-form-overview');

      const [shown, adding] = editCustomParameters.calls.mostRecent().args as [
        unknown,
        unknown,
      ];
      expect(adding).toBe(shown);
      expect(form().draft().fields?.manage_parameters.tds).toBeTrue();
      const chosen = element().querySelector('ion-radio');
      expect(chosen?.getAttribute('aria-label')).toBe(
        'The essentials, adjusted, 11 fields',
      );
      expect(chosen?.querySelector('.preset-title')?.textContent).toBe(
        'The essentials, adjusted',
      );
    });

    it('asks before another preset replaces the fields changed on their page', async () => {
      helper.editCustomParameters = (
        _shown: unknown,
        adding: { manage_parameters: { tds: boolean } },
      ) => {
        adding.manage_parameters.tds = true;
        return Promise.resolve();
      };
      const ask = spyOn(QuestionSheetComponent, 'ask').and.resolveTo(undefined);
      show({ type: PREPARATION_TYPES.V60 });
      await click('#preparation-form-overview');
      await setPreset('all');

      expect(ask).toHaveBeenCalledTimes(1);
      const [, question] = ask.calls.mostRecent().args;
      expect(question.title).toBe('Replace fields?');
      expect(question.text).toBe(
        'Your changes to the fields will be lost. Use this preset instead?',
      );
      // The first one has the focus and loses nothing.
      expect(question.answers.map((answer) => answer.text)).toEqual([
        'Cancel',
        'Replace',
      ]);
      expect(form().draft().preset).toBe('minimal');
      expect(form().draft().fields?.manage_parameters.tds).toBeTrue();
      expect(
        element().querySelector<HTMLIonRadioGroupElement>('ion-radio-group')
          ?.value,
      ).toBe('minimal');

      ask.and.resolveTo('keep');
      await setPreset('all');
      expect(form().draft().preset).toBe('minimal');

      ask.and.resolveTo('replace');
      await setPreset('all');

      expect(form().draft().preset).toBe('all');
      expect(form().draft().fields).toBeUndefined();
      fixture.detectChanges();
      expect(
        [...element().querySelectorAll('.preset-title')].map(
          (title) => title.textContent,
        ),
      ).toEqual([
        'The essentials',
        'To brew again',
        'Measure everything',
        'As template',
      ]);
    });

    it('says what accessories are until one is chosen', async () => {
      show({ type: PREPARATION_TYPES.ORIGAMI });
      const explained = () =>
        element().textContent?.includes(en.PREPARATION_TOOLS_INFORMATION);
      expect(explained()).toBeTrue();

      await click('app-multi-chip-group [aria-label="Add Melodrip"]');
      expect(explained()).toBeFalse();

      await click('app-multi-chip-group [data-chip="Melodrip"]');
      expect(explained()).toBeTrue();
    });

    it('follows the name in its head, quietly by the type while there is none', async () => {
      show({ type: PREPARATION_TYPES.V60 });
      const head = () => element().querySelector('app-detail-head');
      const lines = () =>
        head()?.querySelector('.lines')?.textContent?.replace(/\s+/g, ' ');
      expect(text('app-detail-head h2')).toBe('V60');
      expect(lines()).not.toContain('V60');
      expect(head()?.classList).not.toContain('quiet');

      type('name', 'Travel kit');
      await fixture.whenStable();
      expect(text('app-detail-head h2')).toBe('Travel kit');
      expect(lines()).toContain('V60');
      expect(lines()).toContain('Pourover');
      // Named by the field, so no heading of its own.
      expect(head()?.querySelector('h2')?.getAttribute('role')).toBe(
        'presentation',
      );

      type('name', ' ');
      await fixture.whenStable();
      expect(text('app-detail-head h2')).toBe('V60');
      expect(head()?.classList).toContain('quiet');
    });

    it('keeps the name in its head to one line while somebody types', () => {
      show({ type: PREPARATION_TYPES.V60 });
      const typing = () => {
        fixture.detectChanges();
        return element()
          .querySelector('app-detail-head')
          ?.classList.contains('typing');
      };
      const field = element().querySelector<HTMLElement>('app-cell textarea');

      const focus = (target: HTMLElement | null, kind: string) =>
        target?.dispatchEvent(new FocusEvent(kind, { bubbles: true }));
      focus(field, 'focusin');
      expect(typing()).toBeTrue();
      focus(field, 'focusout');
      expect(typing()).toBeFalse();
      focus(element().querySelector('#preparation-form-type'), 'focusin');
      expect(typing()).toBeFalse();
    });

    it('is not stored without a name: the field says so until there is one', async () => {
      const report = jasmine.createSpy('report').and.resolveTo();
      Object.assign(TestBed.inject(RequiredFields), { report });
      const { add } = storing();
      show({ type: PREPARATION_TYPES.CUSTOM_PREPARATION });
      const wrong = () => text('app-cell .wrong');
      expect(
        element()
          .querySelector('app-cell textarea')
          ?.getAttribute('aria-required'),
      ).toBe('true');
      expect(wrong()).toBeUndefined();

      await save();
      fixture.detectChanges();

      expect(add).not.toHaveBeenCalled();
      expect(report).toHaveBeenCalledOnceWith(element());
      expect(wrong()).toBe('Please enter a name.');

      type('name', 'Ibrik');
      expect(wrong()).toBeUndefined();
    });

    it('suggests the accessories of methods of the same style above the add chip', () => {
      show({ type: PREPARATION_TYPES.ORIGAMI });
      const line = element().querySelector(
        'app-multi-chip-group [aria-label^="Suggestions for "]',
      );

      expect(line?.getAttribute('aria-label')).toBe(
        `Suggestions for ${form().draft().name}`,
      );
      expect(
        [...(line?.querySelectorAll('button') ?? [])].map((button) =>
          button.getAttribute('aria-label'),
        ),
      ).toEqual(['Add Paper', 'Add Melodrip']);
      expect(
        [
          ...element().querySelectorAll('app-multi-chip-group .chips button'),
        ].map((chip) => chip.textContent?.trim()),
      ).toEqual(['Paper', 'Melodrip', 'Add accessory']);
    });

    it('suggests the accessory brewed most with the other methods first', () => {
      // Paper hangs first, Melodrip of the Kalita made more brews.
      storedBrewsOf.and.callFake((_field: string, uuid: string) =>
        uuid === 'kalita'
          ? [
              {
                method_of_preparation: 'kalita',
                method_of_preparation_tools: ['t3'],
              },
            ]
          : [],
      );
      show({ type: PREPARATION_TYPES.ORIGAMI });

      expect(
        [
          ...element().querySelectorAll(
            'app-multi-chip-group [aria-label^="Suggestions for "] button',
          ),
        ].map((button) => button.getAttribute('aria-label')),
      ).toEqual(['Add Melodrip', 'Add Paper']);
    });

    it('adds a suggested accessory as a chosen chip', async () => {
      show({ type: PREPARATION_TYPES.ORIGAMI });

      await click('app-multi-chip-group [aria-label="Add Melodrip"]');

      expect(
        form()
          .draft()
          .tools.map((t) => t.name),
      ).toEqual(['Melodrip']);
      expect(
        element()
          .querySelector('app-multi-chip-group [data-chip="Melodrip"]')
          ?.getAttribute('aria-pressed'),
      ).toBe('true');
      expect(
        element().querySelector(
          'app-multi-chip-group [aria-label="Add Melodrip"]',
        ),
      ).toBeNull();
    });

    it('goes on with connecting a machine', () => {
      show({ type: PREPARATION_TYPES.MOVE2 });

      expect(order()).toContain('Machine');
      expect(text('.machine-next')).toBe(
        'Bluetooth · connected in the next step',
      );
      expect(
        element()
          .querySelector('app-head-save button')
          ?.getAttribute('aria-label'),
      ).toBe('Next: connect');
    });

    it('changes the type on the grid and the style with it', async () => {
      show({ type: PREPARATION_TYPES.V60 });
      sheetAnswers(PREPARATION_TYPES.PORTAFILTER);

      await click('#preparation-form-type');

      expect(create.calls.mostRecent().args[0]).toEqual(
        jasmine.objectContaining({
          component: PreparationAddComponent,
          componentProps: {
            current: PREPARATION_TYPES.V60,
            methodName: 'V60',
          },
        }),
      );
      expect(form().draft().type).toBe(PREPARATION_TYPES.PORTAFILTER);
      expect(form().draft().style_type).toBe(PREPARATION_STYLE_TYPE.ESPRESSO);
    });

    it('names the scale of the style under it only with two scales set up', () => {
      const scale = (id: string, name: string) => ({
        kind: BluetoothTypes.SCALE as const,
        type: 'DECENT',
        id,
        name,
        label: '',
        last_connected: 0,
        platform: '' as const,
      });
      settings.scale_id = 'E';
      settings.known_bluetooth_devices = [
        scale('E', 'Bookoo Themis'),
        scale('F', 'Acaia Pearl S'),
      ];
      show({ type: PREPARATION_TYPES.CUSTOM_PREPARATION });
      const style = () => element().querySelector('#preparation-form-style');
      // One scale: as before.
      expect(style()?.getAttribute('aria-label')).toBe(
        'Preparation style, Espresso',
      );

      settings.scale_setups = [
        { id: 'E', role: 'espresso' },
        { id: 'F', role: 'all' },
      ];
      show({ type: PREPARATION_TYPES.CUSTOM_PREPARATION });

      // The own method starts as an espresso, so it takes the scale for espresso.
      // One word for the field everywhere; spoken without the colon.
      expect(style()?.getAttribute('aria-label')).toBe(
        'Preparation style, Espresso, Scale Bookoo Themis',
      );
      expect(style()?.querySelector('.bq-pick-label')?.textContent).toBe(
        'Preparation style',
      );
      // A quiet line below it.
      expect(text('.scale')).toBe('Scale: Bookoo Themis');
    });

    it('shows the drawing of the type, the photo of a machine in its place', async () => {
      show({ type: PREPARATION_TYPES.V60 });
      const picture = () => [
        // Angular sets the name as a property, not as an attribute.
        (
          element().querySelector('app-detail-head app-thumb ion-icon') as {
            name?: string;
          } | null
        )?.name,
        element()
          .querySelector('app-detail-head app-thumb img')
          ?.getAttribute('src'),
      ];
      expect(picture()).toEqual(['beanconqueror-preparation-v60', undefined]);

      sheetAnswers(PREPARATION_TYPES.SANREMO_YOU);
      await click('#preparation-form-type');

      expect(picture()).toEqual([
        'beanconqueror-preparation-portafilter',
        'assets/custom-ion-icons/beanconqueror-preparation-sanremo-you.svg',
      ]);
    });

    it('keeps a style chosen in its sheet when the type changes', async () => {
      show({ type: PREPARATION_TYPES.V60 });
      sheetAnswers(PREPARATION_STYLE_TYPE.FULL_IMMERSION);
      await click('#preparation-form-style');
      expect(create.calls.mostRecent().args[0]).toEqual(
        jasmine.objectContaining({
          component: ChoiceSheetComponent,
          componentProps: jasmine.objectContaining({
            title: 'Preparation style',
          }),
        }),
      );

      sheetAnswers(PREPARATION_TYPES.PORTAFILTER);
      await click('#preparation-form-type');

      expect(form().draft().style_type).toBe(
        PREPARATION_STYLE_TYPE.FULL_IMMERSION,
      );
    });

    it('takes the accessories chosen in their sheet', async () => {
      show({ type: PREPARATION_TYPES.ORIGAMI });
      sheetAnswers({ chosen: ['Melodrip', 'Kettle'] });

      await click('app-multi-chip-group .add');

      expect(create.calls.mostRecent().args[0]).toEqual(
        jasmine.objectContaining({ component: ChoiceMultiSheetComponent }),
      );
      expect(
        form()
          .draft()
          .tools.map((t) => t.name),
      ).toEqual(['Melodrip', 'Kettle']);
    });

    it('closes at once without changes', async () => {
      show({ type: PREPARATION_TYPES.V60 });

      await form().close();

      expect(modalDismiss).toHaveBeenCalledOnceWith(undefined, 'closed');
    });
  });

  describe('of a stored method', () => {
    it('is "Edit method" with photo and name, type, accessories, fields and note', () => {
      show({ preparation: entries()[0] });

      expect(text('h1')).toBe('Edit preparation');
      expect(
        element()
          .querySelector('ion-buttons ion-button')
          ?.getAttribute('aria-label'),
      ).toBe('Close editing');
      expect(order()).toEqual([
        'Preparation',
        'photos',
        'Name',
        'Type and preparation style',
        'Type',
        'Accessories',
        'Fields',
        'Note',
      ]);
      expect(text('#preparation-form-fields .value')).toBe('As template');
      expect(
        [
          ...element().querySelectorAll('app-multi-chip-group .chips button'),
        ].map((chip) => chip.getAttribute('aria-pressed')),
      ).toEqual(['true', 'false', null, null]);
      expect(trackEvent).toHaveBeenCalledWith('PREPARATION', 'EDIT');
    });

    it('names a type of a newer app as an own method and keeps it', () => {
      show({
        preparation: storedPreparation('new', {
          name: 'New dripper',
          type: 'NEW_DRIPPER' as PREPARATION_TYPES,
        }),
      });

      expect(
        element()
          .querySelector('#preparation-form-type')
          ?.getAttribute('aria-label'),
      ).toBe('Type, Own preparation');
      expect(form().draft().type).toBe('NEW_DRIPPER' as PREPARATION_TYPES);
    });

    it('keeps the focus on the accessories when a taken suggestion makes them one row', async () => {
      entries.update(([v60, ...rest]) => [
        {
          ...v60,
          tools: ['Paper', 'Cloth', 'Kettle', 'Scale', 'Timer', 'Dripper'].map(
            (name, index) => tool(name, `own${index}`),
          ),
        },
        ...rest,
      ]);
      show({ preparation: entries()[0] });

      await click('app-multi-chip-group [aria-label="Add Melodrip"]');
      // Ionic renders the new row a few frames later.
      for (
        let frame = 0;
        frame < 30 && document.activeElement?.id !== 'preparation-form-tools';
        frame++
      ) {
        await new Promise((resolve) => requestAnimationFrame(resolve));
      }

      expect(form().draft().tools.length).toBe(7);
      expect(document.activeElement?.id).toBe('preparation-form-tools');
    });

    it('offers the page of accessories also from 7 accessories on, below their row', async () => {
      entries.update(([v60, ...rest]) => [
        {
          ...v60,
          tools: ['A', 'B', 'C', 'D', 'E', 'F', 'G'].map((name) =>
            tool(name, `many-${name}`),
          ),
        },
        ...rest,
      ]);
      show({ preparation: entries()[0] });
      create.and.resolveTo({
        present: () => Promise.resolve(),
        onWillDismiss: () => Promise.resolve({}),
      });

      expect(
        element()
          .querySelector('#preparation-form-tools')
          ?.getAttribute('aria-label'),
      ).toBe('7 of 8, A, B, C …, choose accessories');
      expect(text('#preparation-form-tools .label')).toBe('7 of 8');
      expect(text('#preparation-form-tools .description')).toBe('A, B, C …');
      await click('#preparation-form-tools-manage');

      expect(create.calls.mostRecent().args[0]).toEqual(
        jasmine.objectContaining({
          component: PreparationToolsComponent,
          componentProps: { uuid: 'v60' },
        }),
      );
    });

    it('takes over what the page of accessories stored', async () => {
      show({ preparation: entries()[0] });
      create.and.resolveTo({
        present: () => Promise.resolve(),
        onWillDismiss: () => {
          entries.update(([v60, ...rest]) => [
            { ...v60, tools: [tool('Hario paper', 't1')] },
            ...rest,
          ]);
          return Promise.resolve({});
        },
      });

      await click('#preparation-form-tools-manage');

      expect(create.calls.mostRecent().args[0]).toEqual(
        jasmine.objectContaining({
          component: PreparationToolsComponent,
          componentProps: { uuid: 'v60' },
        }),
      );
      expect(
        form()
          .draft()
          .tools.map((t) => t.name),
      ).toEqual(['Hario paper']);
      await form().close();
      expect(modalDismiss).toHaveBeenCalledOnceWith(undefined, 'closed');
    });

    it('stores the accessories added in the form before their page opens, and lists them once', async () => {
      const saveTool = jasmine
        .createSpy('saveTool')
        .and.callFake((uuid: string, ...added: IPreparation['tools']) => {
          entries.update((all) =>
            all.map((entry) =>
              entry.config.uuid === uuid
                ? { ...entry, tools: [...entry.tools, ...added] }
                : entry,
            ),
          );
          return Promise.resolve(true);
        });
      Object.assign(TestBed.inject(PreparationCommands), { saveTool });
      show({ preparation: entries()[0] });
      await click('app-multi-chip-group [aria-label="Add Melodrip"]');
      let listed: string[] = [];
      create.and.callFake(() => {
        listed = entries()[0].tools.map((t) => t.name);
        return Promise.resolve({
          present: () => Promise.resolve(),
          onWillDismiss: () => Promise.resolve({}),
        });
      });

      await click('#preparation-form-tools-manage');

      expect(saveTool).toHaveBeenCalledOnceWith(
        'v60',
        jasmine.objectContaining({ name: 'Melodrip', archived: false }),
      );
      expect(listed).toEqual(['Paper', 'Cloth', 'Melodrip']);
      expect(
        form()
          .draft()
          .tools.map((t) => t.name),
      ).toEqual(['Paper', 'Cloth', 'Melodrip']);
      // Stored now, so closing loses nothing and does not ask.
      await form().close();
      expect(modalDismiss).toHaveBeenCalledOnceWith(undefined, 'closed');
    });

    it('does not open the page of accessories when the added ones could not be stored', async () => {
      const saveTool = jasmine.createSpy('saveTool').and.resolveTo(false);
      const showMessage = jasmine.createSpy('showMessage').and.resolveTo();
      Object.assign(TestBed.inject(PreparationCommands), { saveTool });
      Object.assign(TestBed.inject(UIAlert), { showMessage });
      show({ preparation: entries()[0] });
      await click('app-multi-chip-group [aria-label="Add Melodrip"]');

      await click('#preparation-form-tools-manage');

      expect(showMessage).toHaveBeenCalledOnceWith(
        'STORAGE_SAVE_FAILED',
        undefined,
        undefined,
        true,
      );
      expect(create).not.toHaveBeenCalled();
      expect(closeToast).not.toHaveBeenCalled();
      expect(
        form()
          .draft()
          .tools.map((t) => t.name),
      ).toEqual(['Paper', 'Cloth', 'Melodrip']);
    });

    it('stores accessories taken off or chosen again before their page opens, and keeps them on closing', async () => {
      const saveTool = jasmine
        .createSpy('saveTool')
        .and.callFake((uuid: string, ...changed: IPreparation['tools']) => {
          entries.update((all) =>
            all.map((entry) =>
              entry.config.uuid === uuid
                ? {
                    ...entry,
                    tools: entry.tools.map(
                      (t) =>
                        changed.find((c) => c.config.uuid === t.config.uuid) ??
                        t,
                    ),
                  }
                : entry,
            ),
          );
          return Promise.resolve(true);
        });
      Object.assign(TestBed.inject(PreparationCommands), { saveTool });
      show({ preparation: entries()[0] });
      const chip = (name: string) =>
        [
          ...element().querySelectorAll<HTMLElement>(
            'app-multi-chip-group .chips button',
          ),
        ].find((button) => button.textContent?.trim() === name);
      chip('Paper')?.click();
      chip('Cloth')?.click();
      await fixture.whenStable();
      let listed: [string, boolean][] = [];
      create.and.callFake(() => {
        listed = entries()[0].tools.map((t) => [t.name, t.archived]);
        return Promise.resolve({
          present: () => Promise.resolve(),
          onWillDismiss: () => Promise.resolve({}),
        });
      });

      await click('#preparation-form-tools-manage');

      expect(listed).toEqual([
        ['Paper', true],
        ['Cloth', false],
      ]);
      expect(
        form()
          .draft()
          .tools.map((t) => [t.name, t.archived]),
      ).toEqual(listed);
      // Stored now, so closing does not ask and does not undo them.
      await form().close();
      expect(modalDismiss).toHaveBeenCalledOnceWith(undefined, 'closed');
      expect(saveTool).toHaveBeenCalledTimes(1);
      expect(showNoteToast).toHaveBeenCalledTimes(1);
      // It is archived by then, not only on saving.
      expect(closeToast).toHaveBeenCalledWith('preparation-form-archived');
    });

    describe('saying what is archived on saving', () => {
      const chip = (name: string) =>
        [
          ...element().querySelectorAll<HTMLElement>(
            'app-multi-chip-group .chips button',
          ),
        ].find((button) => button.textContent?.trim() === name);
      const hint = (text: string) => [
        text,
        false,
        jasmine.objectContaining({
          key: 'preparation-form-archived',
          until: jasmine.anything(),
        }),
      ];

      it('says it for a stored accessory taken off, with how many brews keep it', async () => {
        storedBrewsOf.and.returnValue([
          { method_of_preparation: 'v60', method_of_preparation_tools: ['t1'] },
          { method_of_preparation: 'v60', method_of_preparation_tools: ['t1'] },
        ]);
        show({ preparation: entries()[0] });

        chip('Paper')?.click();
        chip('Cloth')?.click();
        await fixture.whenStable();

        // Pressing an archived one again says nothing.
        expect(showNoteToast.calls.allArgs()).toEqual([
          hint('“Paper” is archived when you save. 2 brews keep it.'),
        ]);

        chip('Cloth')?.click();
        await fixture.whenStable();

        // Under the same key, so it takes the place of the one before.
        expect(showNoteToast.calls.mostRecent().args).toEqual(
          hint('“Cloth” is archived when you save.'),
        );
      });

      it('counts one brew in its own words', async () => {
        storedBrewsOf.and.returnValue([
          { method_of_preparation: 'v60', method_of_preparation_tools: ['t1'] },
        ]);
        show({ preparation: entries()[0] });

        chip('Paper')?.click();
        await fixture.whenStable();

        expect(showNoteToast.calls.mostRecent().args).toEqual(
          hint('“Paper” is archived when you save. 1 brew keeps it.'),
        );
      });

      it('says nothing for an accessory added in the form and taken off again', async () => {
        show({ preparation: entries()[0] });
        await click('app-multi-chip-group [aria-label="Add Melodrip"]');

        chip('Melodrip')?.click();
        await fixture.whenStable();

        expect(
          form()
            .draft()
            .tools.map((t) => t.name),
        ).toEqual(['Paper', 'Cloth']);
        expect(showNoteToast).not.toHaveBeenCalled();
      });

      it('says it once for the accessories taken off in their sheet', async () => {
        entries.update(([v60, ...rest]) => [
          { ...v60, tools: [...v60.tools, tool('Kettle', 't4')] },
          ...rest,
        ]);
        show({ preparation: entries()[0] });

        sheetAnswers({ chosen: [] });
        await click('app-multi-chip-group .add');

        expect(showNoteToast.calls.allArgs()).toEqual([
          hint('2 accessories are archived when you save.'),
        ]);

        sheetAnswers({ chosen: ['Kettle'] });
        await click('app-multi-chip-group .add');
        sheetAnswers({ chosen: [] });
        await click('app-multi-chip-group .add');

        expect(showNoteToast.calls.mostRecent().args).toEqual(
          hint('“Kettle” is archived when you save.'),
        );
      });
    });

    it('opens the page of accessories once on a second tap', async () => {
      let stored!: (saved: boolean) => void;
      const saveTool = jasmine.createSpy('saveTool').and.callFake(
        (uuid: string, ...added: IPreparation['tools']) =>
          new Promise<boolean>((resolve) => {
            stored = (saved) => {
              entries.update(([v60, ...rest]) => [
                { ...v60, tools: [...v60.tools, ...added] },
                ...rest,
              ]);
              resolve(saved);
            };
          }),
      );
      Object.assign(TestBed.inject(PreparationCommands), { saveTool });
      show({ preparation: entries()[0] });
      await click('app-multi-chip-group [aria-label="Add Melodrip"]');
      create.and.resolveTo({
        present: () => Promise.resolve(),
        onWillDismiss: () => Promise.resolve({}),
      });
      const manage = () =>
        element()
          .querySelector<HTMLElement>('#preparation-form-tools-manage')
          ?.click();

      manage();
      manage();
      stored(true);
      await fixture.whenStable();
      manage();
      await fixture.whenStable();

      expect(saveTool).toHaveBeenCalledTimes(1);
      // Once the page closed, it opens again.
      expect(create).toHaveBeenCalledTimes(2);
    });

    it('does not ask about the stored accessories when the page could not open', async () => {
      const saveTool = jasmine
        .createSpy('saveTool')
        .and.callFake((uuid: string, ...added: IPreparation['tools']) => {
          entries.update(([v60, ...rest]) => [
            { ...v60, tools: [...v60.tools, ...added] },
            ...rest,
          ]);
          return Promise.resolve(true);
        });
      Object.assign(TestBed.inject(PreparationCommands), { saveTool });
      show({ preparation: entries()[0] });
      await click('app-multi-chip-group [aria-label="Add Melodrip"]');
      create.and.rejectWith(new Error('no modal'));

      await expectAsync(
        (
          fixture.componentInstance as unknown as {
            manageTools(): Promise<void>;
          }
        ).manageTools(),
      ).toBeRejected();
      await form().close();

      expect(modalDismiss).toHaveBeenCalledOnceWith(undefined, 'closed');
    });
  });

  it('shows the first photo in its head, the drawing of the type without one', () => {
    show({
      preparation: { ...entries()[0], attachments: ['one.jpg', 'two.jpg'] },
    });
    const thumb = () =>
      fixture.debugElement.query(By.directive(ThumbComponent))
        .componentInstance as ThumbComponent;
    expect(thumb().photo()).toBe('one.jpg');

    fixture.debugElement
      .query(By.css('photo-add'))
      .triggerEventHandler('changed', ['two.jpg']);
    fixture.detectChanges();
    expect(thumb().photo()).toBe('two.jpg');

    fixture.debugElement
      .query(By.css('photo-add'))
      .triggerEventHandler('changed', []);
    fixture.detectChanges();
    expect(thumb().photo()).toBeUndefined();
    expect(thumb().icon()).toBe('beanconqueror-preparation-v60');
  });

  describe('beside the list', () => {
    beforeEach(() => {
      inPane = true;
    });

    it('has its title and headings a level lower and takes the focus with its title', async () => {
      show({ preparation: entries()[0] });
      document.body.append(element());
      await fixture.whenStable();

      const level = (selector: string) =>
        element().querySelector(selector)?.getAttribute('aria-level');
      expect(level('h1')).toBe('2');
      for (const heading of element().querySelectorAll('.bq-form-sheet h2')) {
        expect(heading.getAttribute('aria-level')).toBe('3');
      }
      for (
        let frame = 0;
        frame < 30 && document.activeElement?.id !== 'preparation-form-title';
        frame++
      ) {
        await new Promise((resolve) => requestAnimationFrame(resolve));
      }
      expect(document.activeElement?.id).toBe('preparation-form-title');
    });

    it('tells its page once it is done, and lets go at once while nothing has changed', async () => {
      storing();
      show({ preparation: entries()[0] });
      const closed: boolean[] = [];
      fixture.componentInstance.closed.subscribe((saved) => closed.push(saved));

      expect(await fixture.componentInstance.confirmLeave()).toBeTrue();
      expect(closed).toEqual([]);

      await save();
      expect(closed).toEqual([true]);
      await form().close();
      expect(closed).toEqual([true, false]);
      expect(modalDismiss).not.toHaveBeenCalled();
    });
  });

  it('does not store again an accessory deleted after the page of accessories closed', async () => {
    const edit = jasmine.createSpy('edit').and.resolveTo(true);
    Object.assign(TestBed.inject(PreparationCommands), { edit });
    Object.assign(TestBed.inject(UIImage), {
      deleteRemovedPhotos: () => Promise.resolve(),
      deleteAddedPhotos: () => Promise.resolve(),
    });
    Object.assign(TestBed.inject(UIToast), {
      showInfoToast: () => Promise.resolve(),
    });
    show({ preparation: entries()[0] });
    // Its deletion ran once Undo was gone, with the form open again.
    entries.update(([v60, ...rest]) => [
      { ...v60, tools: v60.tools.filter((t) => t.config.uuid !== 't1') },
      ...rest,
    ]);

    await (
      fixture.componentInstance as unknown as { save(): Promise<void> }
    ).save();

    expect(
      (edit.calls.mostRecent().args[0] as IPreparation).tools.map(
        (t) => t.name,
      ),
    ).toEqual(['Cloth']);
  });

  describe('with a name of several lines in its head', () => {
    const typing = () =>
      element().querySelector('app-detail-head').classList.contains('typing');
    const send = (event: Event, to: EventTarget) => {
      to.dispatchEvent(event);
      fixture.detectChanges();
    };
    const bubbling = { bubbles: true };
    let field: HTMLElement;

    beforeEach(() => {
      jasmine.clock().install();
      show({ preparation: entries()[0] });
      field = element().querySelector('#preparation-form-name textarea');
      send(new FocusEvent('focusin', bubbling), field);
    });
    afterEach(() => jasmine.clock().uninstall());

    it('unfolds it once the key that was pressed has had its click', () => {
      send(new PointerEvent('pointerdown', bubbling), field);
      send(new FocusEvent('focusout', bubbling), field);
      expect(typing()).toBeTrue();

      send(new PointerEvent('pointerup', bubbling), field);
      expect(typing()).toBeTrue();
      jasmine.clock().tick(1);
      fixture.detectChanges();
      expect(typing()).toBeFalse();
    });

    it('unfolds it at once where the field is left without a finger', () => {
      expect(typing()).toBeTrue();
      send(new FocusEvent('focusout', bubbling), field);
      expect(typing()).toBeFalse();
    });
  });

  describe('of a copy', () => {
    it('says what it copies and offers to connect the machine the method keeps', () => {
      show({ copyOf: entries()[2] });

      expect(text('.intro')).toBe(
        'Copy of Espresso Sanremo with type, preparation style, accessories and fields. There was no note.',
      );
      expect(form().draft().name).toBe('Copy of Espresso Sanremo');
      expect(text('[aria-labelledby="preparation-form-machine-title"] p')).toBe(
        'Machine not taken over. Sanremo YOU stays with Espresso Sanremo.',
      );
      expect(
        element().querySelector('#preparation-form-tools-manage'),
      ).toBeNull();
      expect(trackEvent).toHaveBeenCalledWith('PREPARATION', 'REPEAT');
    });

    describe('opens its fields', () => {
      beforeEach(() => {
        helper.editCustomParameters = (
          _shown: unknown,
          adding: IPreparation,
        ) => {
          adding.use_custom_parameters = true;
          adding.manage_parameters.tds = true;
          return Promise.resolve();
        };
      });

      it('and stores what was changed there, the method it copies as it was', async () => {
        const { add, edit } = storing();
        const before = structuredClone(entries()[0]);
        show({ copyOf: entries()[0] });
        expect(text('#preparation-form-fields .value')).toBe('As template');

        await click('#preparation-form-fields');
        expect(text('#preparation-form-fields .value')).toMatch(
          /^\d+ of \d+ in the form$/,
        );
        await save();

        const [added] = add.calls.mostRecent().args as [IPreparation];
        expect(added.use_custom_parameters).toBeTrue();
        expect(added.manage_parameters.tds).toBeTrue();
        expect(before.manage_parameters.tds).toBeFalse();
        expect(entries()[0]).toEqual(before);
        expect(edit).not.toHaveBeenCalled();
      });

      it('and stores nothing once they are discarded', async () => {
        const { add, edit } = storing();
        show({ copyOf: entries()[0] });
        await click('#preparation-form-fields');
        const ask = spyOn(QuestionSheetComponent, 'ask').and.resolveTo(
          'discard',
        );

        await form().close();

        expect(ask).toHaveBeenCalledTimes(1);
        expect(modalDismiss).toHaveBeenCalledOnceWith(undefined, 'closed');
        expect(add).not.toHaveBeenCalled();
        expect(edit).not.toHaveBeenCalled();
      });
    });

    it('says that the note came along', () => {
      show({ copyOf: entries()[0] });

      expect(text('.intro')).toBe(
        'Copy of V60 02 with type, preparation style, accessories, fields and note.',
      );
      expect(
        element().querySelector('#preparation-form-machine-title'),
      ).toBeNull();
    });
  });
});
