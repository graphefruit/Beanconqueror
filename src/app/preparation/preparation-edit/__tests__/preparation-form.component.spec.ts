// Loaded first: preparation.ts and this helper import each other through the
// brew detail page, which needs the finished Preparation class on load.
import '../../../../services/uiPreparationHelper';

import { CUSTOM_ELEMENTS_SCHEMA, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { IonModalToken, ModalController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import en from '../../../../assets/i18n/en.json';
import { BluetoothTypes } from '../../../../classes/devices/types';
import { Settings } from '../../../../classes/settings/settings';
import { PhotoAddComponent } from '../../../../components/photo-add/photo-add.component';
import { ChoiceMultiSheetComponent } from '../../../../components/ui/choice-multi-sheet/choice-multi-sheet.component';
import {
  ChoiceSheetComponent,
  CHOSEN_ROLE,
} from '../../../../components/ui/choice-sheet/choice-sheet.component';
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
  let entries: ReturnType<typeof signal<IPreparation[]>>;
  let settings: Settings;
  let helper: Record<string, unknown>;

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
        '#preparation-form-type, #preparation-form-name-label, #preparation-form-note-label, .tools .head, fieldset legend, h2.bq-section-title, #preparation-form-fields',
      ),
    ].map(
      (node) =>
        node.getAttribute('aria-label')?.split(',')[0] ??
        node.textContent?.trim() ??
        '',
    );
  }

  beforeEach(() => {
    create = jasmine.createSpy('create');
    modalDismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    trackEvent = jasmine.createSpy('trackEvent');
    settings = new Settings();
    helper = {};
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
          useValue: {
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
        { provide: UIToast, useValue: {} },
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

  describe('of a new method', () => {
    it('is "New method" with type and style first and asks what it records', () => {
      show({ type: PREPARATION_TYPES.V60 });

      expect(text('[role="heading"]')).toBe('New preparation');
      expect(order()).toEqual([
        'Type',
        'Name',
        'What do you record?',
        'Accessories',
        'Photo',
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
      const template = Object.entries(new Settings().manage_parameters).filter(
        ([key, on]) => on && key !== 'set_last_coffee_brew',
      ).length;

      // Bean and method count, as everywhere a number of fields shows.
      expect(radios.map((radio) => radio.getAttribute('aria-label'))).toEqual([
        'The essentials, 10 fields',
        'To brew again, 15 fields',
        jasmine.stringMatching(/^Measure everything, \d+ fields$/),
        `As template, ${template} fields`,
      ]);
      expect(form().draft().preset).toBe('minimal');
    });

    it('sums up the fields of the chosen preset below it and moves with the choice', async () => {
      settings.manage_parameters.set_last_coffee_brew = true;
      show({ type: PREPARATION_TYPES.V60 });
      const overview = () =>
        element().querySelector<HTMLElement>('#preparation-form-overview');
      const previous = () =>
        overview().closest('ion-item')?.previousElementSibling;

      expect(
        previous()?.querySelector<HTMLIonRadioElement>('ion-radio')?.value,
      ).toBe('minimal');
      expect(overview().getAttribute('aria-label')).toBe(
        'Fields and hints, 10 fields · 7 preset: Bean Type, Dose (g), Grinder, Grind Setting, Brew Temperature, Brew time, Amount of water. Opens Fields and hints',
      );
      expect(overview().getAttribute('aria-haspopup')).toBe('dialog');

      (
        fixture.componentInstance as unknown as {
          setPreset(preset: string): void;
        }
      ).setPreset('template');
      await fixture.whenStable();
      fixture.detectChanges();

      expect(
        previous()?.querySelector<HTMLIonRadioElement>('ion-radio')?.value,
      ).toBe('template');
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
      expect(text('#preparation-form-overview .value')).toBe(
        '11 fields · none preset',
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
      const ask = jasmine
        .createSpy('showConfirmWithYesNoTranslation')
        .and.resolveTo('NO');
      (
        TestBed.inject(UIAlert) as unknown as {
          showConfirmWithYesNoTranslation: jasmine.Spy;
        }
      ).showConfirmWithYesNoTranslation = ask;
      show({ type: PREPARATION_TYPES.V60 });
      await click('#preparation-form-overview');
      const setPreset = (preset: string) =>
        (
          fixture.componentInstance as unknown as {
            setPreset(preset: string): Promise<void>;
          }
        ).setPreset(preset);

      await setPreset('all');

      expect(ask).toHaveBeenCalledOnceWith(
        'PREPARATION_FORM_PRESET_REPLACE_FIELDS',
        undefined,
        'PREPARATION_FORM_PRESET_REPLACE',
        'CANCEL',
        true,
      );
      expect(form().draft().preset).toBe('minimal');
      expect(form().draft().fields?.manage_parameters.tds).toBeTrue();
      expect(
        element().querySelector<HTMLIonRadioGroupElement>('ion-radio-group')
          ?.value,
      ).toBe('minimal');

      ask.and.resolveTo('YES');
      await setPreset('all');

      expect(form().draft().preset).toBe('all');
      expect(form().draft().fields).toBeUndefined();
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
      ).toEqual(['Add accessory']);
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
      expect(text('.navrow.static .value')).toBe(
        'Bluetooth · connected in the next step',
      );
      expect(text('ion-footer ion-button')).toBe('Next: connect');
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
      expect(style()?.querySelector('.label')?.textContent).toBe(
        'Preparation style',
      );
      // A quiet second line below the value.
      expect(style()?.querySelector('.meta')?.textContent).toBe(
        'Scale: Bookoo Themis',
      );
    });

    it('shows the drawing of the type, the photo of a machine in its place', async () => {
      show({ type: PREPARATION_TYPES.V60 });
      const picture = () => [
        // Angular sets the name as a property, not as an attribute.
        (
          element().querySelector(
            '#preparation-form-type .bq-illu ion-icon',
          ) as { name?: string } | null
        )?.name,
        element()
          .querySelector('#preparation-form-type .bq-illu img')
          ?.getAttribute('src'),
      ];
      expect(picture()).toEqual(['beanconqueror-preparation-v60', undefined]);

      sheetAnswers(PREPARATION_TYPES.SANREMO_YOU);
      await click('#preparation-form-type');

      expect(picture()).toEqual([
        undefined,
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
    it('is "Edit method" with name, photo, note, type, accessories and fields', () => {
      show({ preparation: entries()[0] });

      expect(text('[role="heading"]')).toBe('Edit preparation');
      expect(
        element()
          .querySelector('ion-buttons ion-button')
          ?.getAttribute('aria-label'),
      ).toBe('Close editing');
      expect(order()).toEqual([
        'Name',
        'Photo',
        'Note',
        'Type',
        'Accessories',
        'Fields',
      ]);
      expect(text('#preparation-form-fields .value')).toBe('As template');
      expect(
        [
          ...element().querySelectorAll('app-multi-chip-group .chips button'),
        ].map((chip) => chip.getAttribute('aria-pressed')),
      ).toEqual([null, 'true', 'false']);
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
        element().querySelector('.tools-row #preparation-form-tools'),
      ).not.toBeNull();
      await click('.tools-row #preparation-form-tools-manage');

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
    });

    describe('saying what is archived on saving', () => {
      let showInfoToast: jasmine.Spy;
      const chip = (name: string) =>
        [
          ...element().querySelectorAll<HTMLElement>(
            'app-multi-chip-group .chips button',
          ),
        ].find((button) => button.textContent?.trim() === name);
      const hint = (text: string) => [
        text,
        false,
        undefined,
        jasmine.objectContaining({
          key: 'preparation-form-archived',
          until: jasmine.anything(),
        }),
      ];

      beforeEach(() => {
        showInfoToast = jasmine.createSpy('showInfoToast').and.resolveTo();
        Object.assign(TestBed.inject(UIToast), { showInfoToast });
      });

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
        expect(showInfoToast.calls.allArgs()).toEqual([
          hint('“Paper” is archived when you save. 2 brews keep it.'),
        ]);

        chip('Cloth')?.click();
        await fixture.whenStable();

        // Under the same key, so it takes the place of the one before.
        expect(showInfoToast.calls.mostRecent().args).toEqual(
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

        expect(showInfoToast.calls.mostRecent().args).toEqual(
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
        expect(showInfoToast).not.toHaveBeenCalled();
      });

      it('says it once for the accessories taken off in their sheet', async () => {
        entries.update(([v60, ...rest]) => [
          { ...v60, tools: [...v60.tools, tool('Kettle', 't4')] },
          ...rest,
        ]);
        show({ preparation: entries()[0] });

        sheetAnswers({ chosen: [] });
        await click('app-multi-chip-group .add');

        expect(showInfoToast.calls.allArgs()).toEqual([
          hint('2 accessories are archived when you save.'),
        ]);

        sheetAnswers({ chosen: ['Kettle'] });
        await click('app-multi-chip-group .add');
        sheetAnswers({ chosen: [] });
        await click('app-multi-chip-group .add');

        expect(showInfoToast.calls.mostRecent().args).toEqual(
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

  describe('of a copy', () => {
    it('says what it copies and offers to connect the machine the method keeps', () => {
      show({ copyOf: entries()[2] });

      expect(text('.intro')).toBe(
        'Copy of Espresso Sanremo with type, preparation style, accessories and fields. There was no note.',
      );
      expect(form().draft().name).toBe('Copy of Espresso Sanremo');
      expect(text('.machine-note')).toBe(
        'Machine not taken over. Sanremo YOU stays with Espresso Sanremo.',
      );
      expect(
        element().querySelector('#preparation-form-tools-manage'),
      ).toBeNull();
      expect(trackEvent).toHaveBeenCalledWith('PREPARATION', 'REPEAT');
    });

    it('says that the note came along', () => {
      show({ copyOf: entries()[0] });

      expect(text('.intro')).toBe(
        'Copy of V60 02 with type, preparation style, accessories, fields and note.',
      );
      expect(element().querySelector('.machine-note')).toBeNull();
    });
  });
});
