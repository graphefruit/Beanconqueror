import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  CUSTOM_ELEMENTS_SCHEMA,
  Input,
  NO_ERRORS_SCHEMA,
  OnDestroy,
  provideZonelessChangeDetection,
  Signal,
  signal,
  WritableSignal,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormsModule, NgModel } from '@angular/forms';
import { By } from '@angular/platform-browser';

import {
  IonBadge,
  IonButton,
  IonCard,
  IonCol,
  IonGrid,
  IonIcon,
  IonInput,
  IonItem,
  IonLabel,
  IonList,
  IonRange,
  IonRow,
  IonSelect,
  IonSelectOption,
  IonTextarea,
  ModalController,
  Platform,
} from '@ionic/angular';

import { provideTranslateService, TranslatePipe } from '@ngx-translate/core';
import moment from 'moment';
import { EMPTY } from 'rxjs';

import { SayingScale } from '../../../../brew-session/__tests__/linked-scale';
import type { FormerFormSession } from '../../../../brew-session/former-form';
import {
  BREW_FORM_FIELDS,
  BrewFieldLayout,
} from '../../../../brew-session/rules/brewFieldLayout';
import { Brew } from '../../../../classes/brew/brew';
import { BrewFlow } from '../../../../classes/brew/brewFlow';
import { Preparation } from '../../../../classes/preparation/preparation';
import { Settings } from '../../../../classes/settings/settings';
import { PREPARATION_STYLE_TYPE } from '../../../../enums/preparations/preparationStyleTypes';
import { BrewFunction } from '../../../../pipes/brew/brewFunction';
import { KeysPipe } from '../../../../pipes/keys';
import { MillFunction } from '../../../../pipes/mill/millFunction';
import { ToFixedPipe } from '../../../../pipes/toFixed';
import { CoffeeBluetoothDevicesService } from '../../../../services/coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { HapticService } from '../../../../services/hapticService/haptic.service';
import { EventQueueService } from '../../../../services/queueService/queue-service.service';
import { TextToSpeechService } from '../../../../services/textToSpeech/text-to-speech.service';
import { UIAlert } from '../../../../services/uiAlert';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIBeanStorage } from '../../../../services/uiBeanStorage';
import { UIBrewHelper } from '../../../../services/uiBrewHelper';
import { UIBrewStorage } from '../../../../services/uiBrewStorage';
import { UIExcel } from '../../../../services/uiExcel';
import { UIFileHelper } from '../../../../services/uiFileHelper';
import { UIHelper } from '../../../../services/uiHelper';
import { UILog } from '../../../../services/uiLog';
import { UIMillStorage } from '../../../../services/uiMillStorage';
import { UIPreparationHelper } from '../../../../services/uiPreparationHelper';
import { UIPreparationStorage } from '../../../../services/uiPreparationStorage';
import { UISettingsStorage } from '../../../../services/uiSettingsStorage';
import { UIToast } from '../../../../services/uiToast';
import { UIWaterStorage } from '../../../../services/uiWaterStorage';
import { BeanStore } from '../../../../stores/beans/bean.store';
import {
  BREW_ORDER_FIELDS,
  writtenBrewOrder,
} from '../../../../stores/brews/brew-field-order-rules';
import { BrewPrefillStore } from '../../../../stores/brews/brew-prefill.store';
import { BrewUsageStore } from '../../../../stores/brews/brew-usage.store';
import { DeviceState } from '../../../../stores/devices/device-state';
import { MillStore } from '../../../../stores/mills/mill.store';
import { PreparationStore } from '../../../../stores/preparations/preparation.store';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { VesselStore } from '../../../../stores/vessels/vessel.store';
import { createMockUISettingsStorage } from '../../../../test-utils';
import { NO_SUPPLIERS } from '../../../../test-utils/no-suppliers';
import { TimerComponent } from '../../../timer/timer.component';
import { BrewBrewingComponent } from '../brew-brewing.component';

/**
 * The brew graph runs the brew with connected devices (scale, pressure,
 * brew by weight). This stand-in counts how often it is created and
 * destroyed, and offers what the section header reads from it.
 */
@Component({
  // eslint-disable-next-line @angular-eslint/component-selector -- the selector of the real graph
  selector: 'brew-brewing-graph',
  changeDetection: ChangeDetectionStrategy.Eager,
  template: '',
})
class BrewBrewingGraphStubComponent implements OnDestroy {
  public static created = 0;
  public static destroyed = 0;
  /**
   * Without a device or a curve the graph hides itself. A signal, like the
   * device states the real graph reads.
   */
  public static readonly flowProfileHidden = signal(true);

  @Input() public isEdit: boolean;
  @Input() public brewComponent: BrewBrewingComponent;
  @Input() public data: Brew;

  public readonly instance = jasmine.createSpy('instance').and.resolveTo();
  public readonly preparationChanged = jasmine.createSpy('preparationChanged');
  public readonly giveUpScaleWait = jasmine.createSpy();
  public readonly weighedByScale = signal(false);
  public readonly sources = signal({ unused: [] });
  public readonly shownSources = signal(NO_SUPPLIERS);
  public readonly awaitsShot = signal(false);

  constructor() {
    BrewBrewingGraphStubComponent.created++;
  }

  public shallFlowProfileBeHidden(): boolean {
    return BrewBrewingGraphStubComponent.flowProfileHidden();
  }

  public ngOnDestroy(): void {
    BrewBrewingGraphStubComponent.destroyed++;
  }
}

/** The uuid of the method of the brew. */
const METHOD = 'method';

/** The switches of the fields, to switch them by name. */
function switchesOf(_target: Settings | Preparation): Record<string, boolean> {
  return _target.manage_parameters as unknown as Record<string, boolean>;
}

/**
 * The brew form renders its fields in the configured order, so screen
 * readers and the Tab key meet them as they are shown. Uses the real
 * template with the real timers of the stored times; the brew timer and
 * other child components stay inert custom elements, the graph is a
 * stand-in that counts its instances.
 */
describe('BrewBrewingComponent field order', () => {
  let component: BrewBrewingComponent;
  let fixture: ComponentFixture<BrewBrewingComponent>;
  let settings: Settings;
  let brew: Brew;
  let preparation: Preparation;
  /** Counts the saves of the settings and of the methods. */
  let settingsSaves: WritableSignal<number>;
  let preparationSaves: WritableSignal<number>;
  /** Stored methods besides `preparation`, which the brew has, by uuid. */
  let otherMethods: Record<string, Preparation>;
  /** The layout a test sets in place of the one of the settings. */
  let layout: WritableSignal<BrewFieldLayout | undefined>;

  beforeEach(async () => {
    settings = new Settings();
    for (const key of Object.keys(settings.manage_parameters)) {
      switchesOf(settings)[key] = false;
    }
    settings.manage_parameters.brew_temperature_time = true;
    settings.manage_parameters.brew_time = true;
    settings.manage_parameters.coffee_blooming_time = true;
    Object.assign(settings.brew_order.while, {
      brew_temperature_time: 1,
      brew_time: 2,
      coffee_blooming_time: 3,
    });
    BrewBrewingGraphStubComponent.created = 0;
    BrewBrewingGraphStubComponent.flowProfileHidden.set(true);
    BrewBrewingGraphStubComponent.destroyed = 0;

    settingsSaves = signal(0);
    preparationSaves = signal(0);
    otherMethods = {};
    const mockUISettingsStorage = createMockUISettingsStorage();
    mockUISettingsStorage.getSettings.and.returnValue(settings);

    TestBed.overrideComponent(BrewBrewingComponent, {
      set: {
        imports: [
          FormsModule,
          NgTemplateOutlet,
          BrewBrewingGraphStubComponent,
          TimerComponent,
          IonBadge,
          IonButton,
          IonCard,
          IonCol,
          IonGrid,
          IonIcon,
          IonInput,
          IonItem,
          IonLabel,
          IonList,
          IonRange,
          IonRow,
          IonSelect,
          IonSelectOption,
          IonTextarea,
          TranslatePipe,
          KeysPipe,
          ToFixedPipe,
          BrewFunction,
          MillFunction,
        ],
        schemas: [NO_ERRORS_SCHEMA],
      },
    });

    await TestBed.configureTestingModule({
      imports: [BrewBrewingComponent],
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        { provide: UISettingsStorage, useValue: mockUISettingsStorage },
        {
          provide: UIPreparationStorage,
          useValue: jasmine.createSpyObj('UIPreparationStorage', {
            getAllEntries: [],
          }),
        },
        // As the stores hand them out: a new object after every save.
        {
          provide: SettingsStore,
          useValue: {
            settings: computed(() => {
              settingsSaves();
              return { ...settings };
            }),
          },
        },
        {
          provide: PreparationStore,
          useValue: {
            entries: computed(() => {
              preparationSaves();
              return Object.entries({
                [METHOD]: preparation,
                ...otherMethods,
              }).map(([uuid, method]) => ({
                ...method,
                config: { ...method.config, uuid },
              }));
            }),
          },
        },
        {
          provide: UIBrewHelper,
          useValue: jasmine.createSpyObj('UIBrewHelper', ['fieldVisible']),
        },
        {
          provide: UIBrewStorage,
          useValue: jasmine.createSpyObj('UIBrewStorage', ['getAllEntries']),
        },
        {
          provide: UIMillStorage,
          useValue: jasmine.createSpyObj('UIMillStorage', ['getAllEntries']),
        },
        { provide: MillStore, useValue: { entries: () => [] } },
        { provide: VesselStore, useValue: { entries: () => [] } },
        { provide: BrewUsageStore, useValue: { storedBrewsOf: () => [] } },
        { provide: BrewPrefillStore, useValue: {} },
        {
          provide: UIBeanStorage,
          useValue: jasmine.createSpyObj('UIBeanStorage', ['getAllEntries']),
        },
        {
          provide: BeanStore,
          useValue: { entries: signal([]), byUuid: signal(new Map()) },
        },
        {
          provide: UIWaterStorage,
          useValue: jasmine.createSpyObj('UIWaterStorage', ['getAllEntries']),
        },
        {
          provide: UIHelper,
          useValue: jasmine.createSpyObj('UIHelper', ['copyData']),
        },
        {
          provide: UIAnalytics,
          useValue: jasmine.createSpyObj('UIAnalytics', ['trackEvent']),
        },
        {
          provide: UIExcel,
          useValue: jasmine.createSpyObj('UIExcel', ['exportBrewFlowProfile']),
        },
        {
          provide: UIFileHelper,
          useValue: jasmine.createSpyObj('UIFileHelper', [
            'readInternalJSONFile',
          ]),
        },
        {
          provide: UIAlert,
          useValue: jasmine.createSpyObj('UIAlert', ['showMessage']),
        },
        {
          provide: UIPreparationHelper,
          useValue: jasmine.createSpyObj('UIPreparationHelper', [
            'detailPreparation',
          ]),
        },
        {
          provide: UIToast,
          useValue: jasmine.createSpyObj('UIToast', ['showInfoToast']),
        },
        {
          provide: UILog,
          useValue: jasmine.createSpyObj('UILog', ['log', 'error']),
        },
        {
          provide: CoffeeBluetoothDevicesService,
          useValue: jasmine.createSpyObj('CoffeeBluetoothDevicesService', {
            attachOnEvent: EMPTY,
          }),
        },
        {
          provide: EventQueueService,
          useValue: jasmine.createSpyObj('EventQueueService', {
            dispatch: undefined,
          }),
        },
        {
          provide: HapticService,
          useValue: jasmine.createSpyObj('HapticService', ['vibrate']),
        },
        {
          provide: TextToSpeechService,
          useValue: jasmine.createSpyObj('TextToSpeechService', ['speak']),
        },
        {
          provide: ModalController,
          useValue: jasmine.createSpyObj('ModalController', [
            'create',
            'dismiss',
          ]),
        },
        {
          provide: Platform,
          useValue: { is: () => true, pause: EMPTY, resume: EMPTY },
        },
      ],
      schemas: [CUSTOM_ELEMENTS_SCHEMA],
    }).compileComponents();
  });

  beforeEach(() => {
    // ngAfterViewInit loads the last brew and connects devices; the field
    // order does not depend on it.
    spyOn(BrewBrewingComponent.prototype, 'ngAfterViewInit').and.stub();
    fixture = TestBed.createComponent(BrewBrewingComponent);
    component = fixture.componentInstance;
    spyOn(component, 'setUIParams').and.stub();
    // A test can lay the form out itself, to place a field whatever decides
    // whether it is shown. Until then the settings lay it out.
    const form = component as unknown as {
      brewFields: Signal<BrewFieldLayout>;
    };
    const laidOutBySettings = form.brewFields;
    layout = signal<BrewFieldLayout | undefined>(undefined);
    form.brewFields = computed(() => layout() ?? laidOutBySettings());

    brew = new Brew();
    preparation = new Preparation();
    preparation.style_type = PREPARATION_STYLE_TYPE.POUR_OVER;
    brew.method_of_preparation = METHOD;
    spyOn(brew, 'getPreparation').and.callFake(
      () => otherMethods[brew.method_of_preparation] ?? preparation,
    );
    component.data = brew;
    // The fields after the blocks follow a few per frame (see their test);
    // here they are all built at once.
    (
      component as unknown as { fieldsAfterBlocks: WritableSignal<number> }
    ).fieldsAfterBlocks.set(Infinity);
    fixture.detectChanges();
  });

  /** After the next frame and the task queued in it, a step of the form. */
  async function nextFrame(): Promise<void> {
    await new Promise((resolve) => requestAnimationFrame(resolve));
    await new Promise((resolve) => setTimeout(resolve));
  }

  /** The cards of the form: the fields and the blocks between them. */
  function cards(): HTMLElement[] {
    return Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll('ion-card'),
    );
  }

  /** The card of the blocks, with the graph. */
  function blocksCard(): HTMLElement {
    return cards().find((card) => card.querySelector('brew-brewing-graph'));
  }

  /** The named group around the card of the blocks. */
  function blocksGroup(): HTMLElement {
    return blocksCard().closest<HTMLElement>('[role=group]');
  }

  function maximizeControls(): HTMLElement[] {
    return Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>(
        'ion-button[aria-label="A11Y.MAXIMIZE_CONTROLS"]',
      ),
    );
  }

  /** The rows of a card, or the cells of a grid of values. */
  function rowsOf(_card: HTMLElement | undefined): Element[] {
    const grid = _card?.querySelector(':scope > .grid');
    return Array.from((grid ?? _card)?.children ?? []).filter(
      (row) => !row.classList.contains('last-item'),
    );
  }

  /** The rows of the fields before and after the blocks, in markup order. */
  function rowsAround(): { before: Element[]; after: Element[] } {
    const all = cards();
    const blocks = all.indexOf(blocksCard());
    const fieldRows = (_cards: HTMLElement[]) =>
      _cards
        .filter((card) => card.classList.contains('brew-fields'))
        .flatMap((card) => rowsOf(card));
    return {
      before: fieldRows(all.slice(0, blocks)),
      after: fieldRows(all.slice(blocks + 1)),
    };
  }

  /** The rows of all fields in the order of the markup. */
  function rows(): Element[] {
    const { before, after } = rowsAround();
    return [...before, ...after];
  }

  /** The label of the field in a row, or the tag of a row without one. */
  function labelOf(row: Element): string {
    // A timer labels the input it renders.
    const field = row.querySelector<Element & { label?: string }>(
      'ion-input, ion-select, brew-timer',
    );
    return field?.label ?? row.tagName.toLowerCase();
  }

  function labels(): string[] {
    return rows().map(labelOf);
  }

  function graph(): BrewBrewingGraphStubComponent {
    return fixture.debugElement.query(
      By.directive(BrewBrewingGraphStubComponent),
    ).componentInstance as BrewBrewingGraphStubComponent;
  }

  function session(): WritableSignal<FormerFormSession> {
    return (
      component as unknown as { session: WritableSignal<FormerFormSession> }
    ).session;
  }

  /** Lays the form out with these fields and the blocks alone. */
  function layOut(_fields: BrewFieldLayout): void {
    layout.set(_fields.includes('blocks') ? _fields : ['blocks', ..._fields]);
    fixture.detectChanges();
  }

  function sendSettings(): void {
    settingsSaves.update((saves) => saves + 1);
    fixture.detectChanges();
  }

  /** Saves the changed method of the brew, or takes another one. */
  function sendPreparation(): void {
    preparationSaves.update((saves) => saves + 1);
    component.setChoosenPreparation();
  }

  /**
   * The timers that show a time stored with the brew, each with a time of
   * its own so none can stand in for another.
   */
  const STORED_TIMERS = [
    {
      name: 'temperature time',
      parameter: 'brew_temperature_time',
      label: 'BREW_DATA_TEMPERATURE_TIME',
      seconds: 95,
      milliseconds: 120,
      shown: '01:35.120',
      timer: () => component.brewTemperatureTime,
    },
    {
      name: 'bloom time',
      parameter: 'coffee_blooming_time',
      label: 'BREW_DATA_COFFEE_BLOOMING_TIME',
      seconds: 30,
      milliseconds: 250,
      shown: '00:30.250',
      timer: () => component.brewCoffeeBloomingTime,
    },
    {
      name: 'first drip time',
      parameter: 'coffee_first_drip_time',
      label: 'BREW_DATA_COFFEE_FIRST_DRIP_TIME',
      seconds: 8,
      milliseconds: 5,
      shown: '00:08.005',
      timer: () => component.brewFirstDripTime,
    },
  ] as const;
  type StoredTimer = (typeof STORED_TIMERS)[number];

  /** An espresso method shows the first drip time besides the other two. */
  function chooseEspressoMethod(): void {
    settings.manage_parameters.coffee_first_drip_time = true;
    preparation.style_type = PREPARATION_STYLE_TYPE.ESPRESSO;
    sendPreparation();
    fixture.detectChanges();
  }

  /**
   * Stores a time for each of the three timers, as the form does with the
   * times of the last brew or of a brew that is edited.
   */
  function storeTimes(): void {
    for (const stored of STORED_TIMERS) {
      brew[stored.parameter] = stored.seconds;
      brew[`${stored.parameter}_milliseconds` as const] = stored.milliseconds;
    }
  }

  /** Sorts a timer first, as saved in the settings. */
  function sortFirst(_stored: StoredTimer): void {
    Object.assign(
      settings.brew_order,
      writtenBrewOrder([
        _stored.parameter,
        ...BREW_ORDER_FIELDS.filter((key) => key !== _stored.parameter),
      ]),
    );
    sendSettings();
  }

  /** Expects a timer to show the time stored for it, which is unchanged. */
  function expectStoredTimeShown(_stored: StoredTimer, _when: string): void {
    const context = `${_stored.name}, ${_when}`;
    const timer = _stored.timer();
    expect(moment(timer.displayingTime).format('mm:ss.SSS'))
      .withContext(context)
      .toBe(_stored.shown);
    expect([timer.getSeconds(), timer.getMilliseconds()])
      .withContext(context)
      .toEqual([_stored.seconds, _stored.milliseconds]);
    expect([
      brew[_stored.parameter],
      brew[`${_stored.parameter}_milliseconds` as const],
    ])
      .withContext(context)
      .toEqual([_stored.seconds, _stored.milliseconds]);
  }

  describe('after a shot import', () => {
    const IMPORTED = {
      machine: 'GaggiMate',
      time: '8:12',
      rows: [
        {
          field: 'grind_size' as const,
          label: 'BREW_DATA_GRIND_SIZE',
          value: '14.5',
          before: '15',
        },
        { field: 'note' as const, label: 'BREW_DATA_NOTES', value: 'Sour' },
      ],
    };

    function origin(): HTMLElement | null {
      return (fixture.nativeElement as HTMLElement).querySelector(
        '.import-origin',
      );
    }

    it('names the origin first and the source at each field it set', () => {
      layOut(['grind_size', 'note', 'brew_temperature']);
      expect(origin()).toBeNull();

      component.shotImport.set(IMPORTED);
      fixture.detectChanges();

      expect(origin().textContent).toContain('SHOT_IMPORT.ORIGIN');
      const helper = (selector: string) =>
        (fixture.nativeElement as HTMLElement).querySelector<
          Element & { helperText?: string }
        >(selector).helperText;
      expect(helper('ion-input')).toBe(
        'SHOT_IMPORT.FROM · SHOT_IMPORT.INSTEAD',
      );
      expect(helper('ion-textarea')).toBe('SHOT_IMPORT.FROM');
      const inputs = (fixture.nativeElement as HTMLElement).querySelectorAll<
        Element & { helperText?: string }
      >('ion-input');
      expect(inputs[1].helperText).toBeUndefined();
    });

    it('shows the time of the shot, also when its field is off', () => {
      expect(labels()).not.toContain('BREW_CREATION_DATE');

      component.shotImport.set(IMPORTED);
      fixture.detectChanges();

      expect(labels()[labels().length - 1]).toBe('BREW_CREATION_DATE');
    });

    it('takes the import back with "Undo" and says so', () => {
      layOut(['grind_size']);
      component.shotImport.set(IMPORTED);
      fixture.detectChanges();
      const undoShotImport = jasmine
        .createSpy('undoShotImport')
        .and.returnValue(true);
      component.brewBrewingPreparationDeviceEl = {
        undoShotImport,
      } as unknown as BrewBrewingComponent['brewBrewingPreparationDeviceEl'];

      origin().querySelector<HTMLButtonElement>('.import-undo').click();

      expect(undoShotImport).toHaveBeenCalled();
    });
  });

  it('asks for the accessories in their field, not for the method', () => {
    layOut(['method_of_preparation', 'method_of_preparation_tool']);

    const placeholders = rows().map(
      (row) =>
        row.querySelector<Element & { placeholder?: string }>('ion-select')
          ?.placeholder,
    );
    expect(placeholders).toEqual([
      'BREW.PLACE_HOLDER.BREW_DATA_PREPARATION_METHOD',
      'BREW.PLACE_HOLDER.BREW_DATA_PREPARATION_METHOD_TOOL',
    ]);
  });

  it('renders the fields in the configured order as one list, the blocks with the graph before the first measured field', () => {
    // The blocks stand before the first measured field.
    expect(rowsAround().before).toEqual([]);
    expect(labels()).toEqual([
      'BREW_DATA_TEMPERATURE_TIME',
      'BREW_DATA_TIME',
      'BREW_DATA_COFFEE_BLOOMING_TIME',
    ]);
    // No sections any more.
    expect(
      (fixture.nativeElement as HTMLElement).querySelector('[role=heading]'),
    ).toBeNull();
    // The component reaches the graph and the timers inside the layout.
    expect(component.brewBrewingGraphEl as unknown).toBe(graph());
    expect(component.timer).toBeDefined();
    expect(component.brewTemperatureTime).toBeDefined();
    expect(component.brewCoffeeBloomingTime).toBeDefined();
    // Without a section around them, the blocks are a named group. Ionic
    // moves the aria-label of an ion-card into its shadow root, where it
    // names nothing, so the group is an element around the card.
    expect(blocksGroup().tagName).toBe('DIV');
    expect(blocksGroup().getAttribute('aria-label')).toBe(
      'PREPARATION_MACHINE_DEVICES',
    );
    expect(blocksCard().hasAttribute('aria-label')).toBeFalse();

    settings.manage_parameters.brew_temperature = true;
    sendSettings();
    expect(rowsAround().before.map(labelOf)).toEqual([
      'BREW_DATA_BREW_TEMPERATURE',
    ]);
  });

  it('builds the blocks with the form and the fields after them a few per frame, in their order', async () => {
    fixture = TestBed.createComponent(BrewBrewingComponent);
    component = fixture.componentInstance;
    spyOn(component, 'setUIParams').and.stub();
    component.data = brew;
    fixture.detectChanges();

    expect(graph()).toBeDefined();
    expect(labels()).toEqual([]);

    await nextFrame();
    expect(labels()).toEqual(['BREW_DATA_TEMPERATURE_TIME', 'BREW_DATA_TIME']);

    await nextFrame();
    expect(labels()).toEqual([
      'BREW_DATA_TEMPERATURE_TIME',
      'BREW_DATA_TIME',
      'BREW_DATA_COFFEE_BLOOMING_TIME',
    ]);
    // A field the layout brings later is there at once.
    settings.manage_parameters.tds = true;
    sendSettings();
    expect(labels()).toContain('BREW_DATA_TDS');
  });

  it('hides the blocks while they show nothing, and offers the maximized controls at the timer', () => {
    const inBlocks = (_selector: string) =>
      blocksCard().querySelector(_selector) !== null;

    // No device and the time in its field: the hidden graph alone is left.
    expect(blocksGroup().hidden).toBeTrue();
    expect(component.brewBrewingGraphEl as unknown).toBe(graph());
    expect(maximizeControls().length).toBe(1);
    expect(
      maximizeControls()[0].closest('ion-item').querySelector('brew-timer'),
    ).not.toBeNull();
    expect(inBlocks('ion-button')).toBeFalse();

    // Without the field the timer stays with the blocks and shows them.
    settings.manage_parameters.brew_time = false;
    sendSettings();
    expect(blocksGroup().hidden).toBeFalse();
    expect(maximizeControls().length).toBe(1);
    expect(blocksCard().contains(maximizeControls()[0])).toBeTrue();

    // A device shows the graph and what it can do.
    settings.manage_parameters.brew_time = true;
    sendSettings();
    BrewBrewingGraphStubComponent.flowProfileHidden.set(false);
    fixture.detectChanges();
    expect(blocksGroup().hidden).toBeFalse();
    expect(inBlocks('ion-button[aria-label="A11Y.MAXIMIZE_FLOW_GRAPH"]')).toBe(
      true,
    );
    expect(maximizeControls()).toEqual([]);

    // A device that went silent says so with the graph hidden.
    BrewBrewingGraphStubComponent.flowProfileHidden.set(true);
    session().update(
      (run) =>
        Object.create(run, {
          silent: { value: () => ({ scale: 'SCALE_SILENT' }) },
        }) as FormerFormSession,
    );
    fixture.detectChanges();
    expect(blocksGroup().hidden).toBeFalse();
  });

  it('shows the blocks with the row of the scale when two scales have different roles', () => {
    expect(blocksGroup().hidden).toBeTrue();
    expect(blocksCard().querySelector('brew-scale-row')).toBeNull();

    settings.known_bluetooth_devices = [
      {
        kind: 'SCALE',
        type: 'DECENT',
        id: 'E',
        name: 'Decent Scale',
        label: '',
        last_connected: 1,
        platform: '',
      },
      {
        kind: 'SCALE',
        type: 'LUNAR',
        id: 'F',
        name: 'LUNAR-F',
        label: '',
        last_connected: 1,
        platform: '',
      },
    ] as Settings['known_bluetooth_devices'];
    settings.scale_id = 'E';
    settings.scale_setups = [
      { id: 'E', role: 'espresso' },
      { id: 'F', role: 'filter' },
    ];
    sendSettings();

    expect(blocksGroup().hidden).toBeFalse();
    expect(blocksCard().querySelector('brew-scale-row')).not.toBeNull();
  });

  it('keeps the graph and a timer with it when every timed field is off', () => {
    for (const key of Object.keys(settings.manage_parameters)) {
      switchesOf(settings)[key] = false;
    }
    sendSettings();

    expect(labels()).toEqual([]);
    expect(component.brewBrewingGraphEl as unknown).toBe(graph());
    expect(blocksCard().querySelector('brew-timer')).not.toBeNull();
    expect(component.timer).toBeDefined();
    expect(BrewBrewingGraphStubComponent.created).toBe(1);
  });

  it('keeps the graph and the brew timer when the settings change while brewing', () => {
    const graphBefore = graph();
    const timerBefore = fixture.nativeElement.querySelector('brew-timer');

    // Another part of the app sorts and switches parameters and saves.
    settings.brew_order.while.brew_temperature_time = 5;
    settings.manage_parameters.coffee_blooming_time = false;
    sendSettings();

    expect(labels()).toEqual(['BREW_DATA_TIME', 'BREW_DATA_TEMPERATURE_TIME']);
    expect(graph()).toBe(graphBefore);
    expect(BrewBrewingGraphStubComponent.created).toBe(1);
    expect(BrewBrewingGraphStubComponent.destroyed).toBe(0);
    expect(fixture.nativeElement.querySelector('brew-timer')).toBe(timerBefore);
  });

  it('keeps every field when settings are saved without a change of the layout', () => {
    const rowsBefore = rows();

    settings.brew_rating = 10;
    sendSettings();

    const rowsAfter = rows();
    expect(rowsAfter.length).toBe(rowsBefore.length);
    for (const [index, row] of rowsAfter.entries()) {
      expect(row).toBe(rowsBefore[index]);
    }
    expect(BrewBrewingGraphStubComponent.created).toBe(1);
  });

  it('offers only "Start" in the bar before the brew without a scale', () => {
    expect(component.barButtons()).toEqual({
      phase: 'before',
      side: [],
      main: 'start',
    });
    expect(component.barClock()).toBe('0:00');
    expect(component.barIgnored()).toBeFalse();
  });

  it('shows the brew ratio with the grams per litre in the grid, which the water no longer shows there', () => {
    brew.grind_weight = 15;
    brew.brew_quantity = 250;
    layOut(['grind_weight', 'brew_quantity', 'blocks']);
    const grid = (fixture.nativeElement as HTMLElement).querySelector(
      'ion-card.value-grid',
    );
    const values = Array.from(grid.querySelectorAll('.field-value')).map(
      (value) => value.textContent.trim(),
    );
    expect(values).toEqual([jasmine.stringMatching(/ · 60 g\/l$/)]);
  });

  it('offers the units of the amount of water as g and ml and stores their keys', () => {
    layOut(['brew_quantity', 'blocks']);
    const options = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll<
        Element & { value?: string }
      >('ion-select[name=brewQuantityType] ion-select-option'),
    );
    expect(options.map((option) => option.textContent.trim())).toEqual([
      'g',
      'ml',
    ]);
    expect(options.map((option) => option.value)).toEqual(['GR', 'ML']);
  });

  it('lays out the fields of a newly chosen preparation with custom parameters', () => {
    const graphBefore = graph();
    const custom = new Preparation();
    custom.style_type = PREPARATION_STYLE_TYPE.ESPRESSO;
    custom.use_custom_parameters = true;
    for (const key of Object.keys(custom.manage_parameters)) {
      switchesOf(custom)[key] = false;
    }
    custom.manage_parameters.brew_time = true;
    custom.manage_parameters.coffee_first_drip_time = true;
    custom.manage_parameters.brew_temperature_time = true;
    custom.manage_parameters.grind_weight = true;
    custom.manage_parameters.brew_temperature = true;
    Object.assign(custom.brew_order.while, {
      coffee_first_drip_time: 0,
      brew_time: 1,
      brew_temperature_time: 2,
    });
    Object.assign(custom.brew_order.before, {
      brew_temperature: 0,
      grind_weight: 1,
    });
    preparation = custom;

    sendPreparation();
    fixture.detectChanges();

    const around = rowsAround();
    expect(around.before.map(labelOf)).toEqual([
      'BREW_DATA_BREW_TEMPERATURE',
      'BREW_DATA_GRIND_WEIGHT',
    ]);
    expect(around.after.map(labelOf)).toEqual([
      'BREW_DATA_COFFEE_FIRST_DRIP_TIME',
      'BREW_DATA_TIME',
      'ion-item',
      'BREW_DATA_TEMPERATURE_TIME',
    ]);
    // The coffee brew time is written into its row directly.
    expect(component.calculatedCoffeeBrewTime).toBeDefined();
    expect(graph()).toBe(graphBefore);
    expect(BrewBrewingGraphStubComponent.destroyed).toBe(0);
  });

  it('shows a field that is switched on in the open preparation, e.g. TDS by a refractometer', () => {
    preparation.use_custom_parameters = true;
    for (const key of Object.keys(preparation.manage_parameters)) {
      switchesOf(preparation)[key] = false;
    }
    sendPreparation();
    fixture.detectChanges();
    expect(labels()).toEqual([]);

    preparation.manage_parameters.tds = true;
    preparationSaves.update((saves) => saves + 1);
    fixture.detectChanges();

    expect(labels()).toEqual(['BREW_DATA_TDS']);
  });

  describe('rating', () => {
    function ratingSlider(): HTMLIonRangeElement {
      layOut(['rating']);
      return (fixture.nativeElement as HTMLElement).querySelector(
        'ion-card.brew-fields ion-range',
      );
    }

    it('rates from -1 to 5 in whole steps with stars by default', () => {
      const slider = ratingSlider();

      expect(slider.min).toBe(-1);
      expect(slider.max).toBe(5);
      expect(slider.step).toBe(1);
      expect(slider.querySelector('ngx-stars')).not.toBeNull();
    });

    it('rates in half steps with half stars', () => {
      settings.brew_rating_steps = 0.5;
      sendSettings();

      const slider = ratingSlider();

      expect(slider.step).toBe(0.5);
      expect(slider.querySelector('ngx-stars')).not.toBeNull();
    });

    it('rates in finer steps as a number without stars', () => {
      settings.brew_rating_steps = 0.25;
      sendSettings();

      const slider = ratingSlider();

      expect(slider.step).toBe(0.25);
      expect(slider.querySelector('ngx-stars')).toBeNull();
    });
  });

  it('renders every field that can be laid out, on either side of the blocks', () => {
    // The blocks are not repeated with the fields: they are always rendered
    // once, the graph in them.
    layOut([]);
    expect(rows()).toEqual([]);
    expect(BrewBrewingGraphStubComponent.created).toBe(1);

    // No grinder is chosen, so the fields that depend on it are shown.
    for (const { key } of BREW_FORM_FIELDS) {
      if (key === 'blocks') {
        continue;
      }
      layOut([key, 'blocks']);
      const sortedBefore = rowsAround();
      layOut(['blocks', key]);
      const sortedAfter = rowsAround();

      expect(sortedBefore.before.length)
        .withContext(`${key} before the blocks`)
        .toBeGreaterThan(0);
      expect(sortedBefore.after.length)
        .withContext(`${key} before the blocks`)
        .toBe(0);
      expect(sortedAfter.before.length)
        .withContext(`${key} after the blocks`)
        .toBe(0);
      expect(sortedAfter.after.length)
        .withContext(`${key} after the blocks`)
        .toBeGreaterThan(0);
    }
    expect(BrewBrewingGraphStubComponent.created).toBe(1);
  });

  for (const stored of STORED_TIMERS) {
    it(`keeps the stored ${stored.name} after the blocks, also when its timer is sorted first`, () => {
      chooseEspressoMethod();
      const timer = stored.timer();

      // A measured field never stands before the blocks, so a move never
      // creates its timer anew.
      sortFirst(stored);
      expect(rowsAround().before.map(labelOf))
        .withContext(stored.name)
        .toEqual([]);
      expect(rowsAround().after.map(labelOf)[0])
        .withContext(stored.name)
        .toBe(stored.label);
      expect(stored.timer()).withContext(stored.name).toBe(timer);
    });

    it(`shows the stored ${stored.name} when its timer is shown again`, () => {
      chooseEspressoMethod();
      storeTimes();

      settings.manage_parameters[stored.parameter] = false;
      sendSettings();
      expect(labels()).not.toContain(stored.label);
      expect(stored.timer()).toBeUndefined();

      settings.manage_parameters[stored.parameter] = true;
      sendSettings();
      expect(labels()).toContain(stored.label);
      expectStoredTimeShown(stored, 'shown again');
    });
  }

  it('shows the stored times in the timers of a newly chosen preparation with its own sort order', () => {
    // The last brew had a first drip time, which a filter method hides. The
    // timers are created with the stored times, as on opening the form.
    storeTimes();
    layOut([]);
    layout.set(undefined);
    fixture.detectChanges();
    const filter = preparation;
    expect(labels()).toEqual([
      'BREW_DATA_TEMPERATURE_TIME',
      'BREW_DATA_TIME',
      'BREW_DATA_COFFEE_BLOOMING_TIME',
    ]);

    // This one sorts the bloom time first and the temperature time last,
    // and shows the first drip time by its custom parameters.
    const custom = new Preparation();
    custom.style_type = PREPARATION_STYLE_TYPE.POUR_OVER;
    custom.use_custom_parameters = true;
    for (const key of Object.keys(custom.manage_parameters)) {
      switchesOf(custom)[key] = false;
    }
    custom.manage_parameters.brew_time = true;
    custom.manage_parameters.brew_temperature_time = true;
    custom.manage_parameters.coffee_blooming_time = true;
    custom.manage_parameters.coffee_first_drip_time = true;
    Object.assign(custom.brew_order.while, {
      coffee_blooming_time: 0,
      coffee_first_drip_time: 1,
      brew_time: 2,
      brew_temperature_time: 3,
    });
    preparation = custom;
    sendPreparation();
    fixture.detectChanges();

    expect(labels()).toEqual([
      'BREW_DATA_COFFEE_BLOOMING_TIME',
      'BREW_DATA_COFFEE_FIRST_DRIP_TIME',
      'BREW_DATA_TIME',
      'ion-item',
      'BREW_DATA_TEMPERATURE_TIME',
    ]);
    for (const stored of STORED_TIMERS) {
      expectStoredTimeShown(stored, 'preparation with its own sort order');
    }

    preparation = filter;
    sendPreparation();
    fixture.detectChanges();

    expect(labels()).toEqual([
      'BREW_DATA_TEMPERATURE_TIME',
      'BREW_DATA_TIME',
      'BREW_DATA_COFFEE_BLOOMING_TIME',
    ]);
    const [temperatureTime, bloomTime] = STORED_TIMERS;
    expectStoredTimeShown(temperatureTime, 'first preparation again');
    expectStoredTimeShown(bloomTime, 'first preparation again');
  });

  it('shows the stored grind time when its timer is shown again', () => {
    settings.manage_parameters.mill_timer = true;
    brew.mill_timer = 12;
    brew.mill_timer_milliseconds = 340;
    sendSettings();

    settings.manage_parameters.mill_timer = false;
    sendSettings();
    expect(component.brewMillTimer).toBeUndefined();

    settings.manage_parameters.mill_timer = true;
    sendSettings();
    const timer = component.brewMillTimer;
    expect(moment(timer.displayingTime).format('mm:ss.SSS')).toBe('00:12.340');
    expect([timer.getSeconds(), timer.getMilliseconds()]).toEqual([12, 340]);
  });

  it('gives the brew timer the stored brew time to start with, in its field or with the graph', () => {
    brew.brew_time = 42;
    brew.brew_time_milliseconds = 7;
    const timer = () =>
      fixture.nativeElement.querySelector('brew-timer') as {
        initialSeconds?: number;
        initialMilliseconds?: number;
      };

    settings.manage_parameters.brew_time = false;
    sendSettings();
    // The brew timer is inert here; its own test shows the time it gets.
    expect([timer().initialSeconds, timer().initialMilliseconds]).toEqual([
      42, 7,
    ]);

    settings.manage_parameters.brew_time = true;
    sendSettings();
    expect([timer().initialSeconds, timer().initialMilliseconds]).toEqual([
      42, 7,
    ]);
  });

  describe('choosing another method', () => {
    beforeEach(() => {
      // It reads the tools of the method a moment later.
      spyOn(component, 'resetPreparationTools').and.stub();
    });

    /** The select reports the method. */
    function chooseMethod(_style = PREPARATION_STYLE_TYPE.POUR_OVER): void {
      preparation.style_type = _style;
      preparationSaves.update((saves) => saves + 1);
      component.preparationChosen();
    }

    it('lays out the fields of the method chosen in its select', () => {
      const filter = new Preparation();
      const espresso = new Preparation();
      espresso.style_type = PREPARATION_STYLE_TYPE.ESPRESSO;
      for (const method of [filter, espresso]) {
        method.use_custom_parameters = true;
        for (const key of Object.keys(method.manage_parameters)) {
          switchesOf(method)[key] = false;
        }
        method.manage_parameters.method_of_preparation = true;
      }
      filter.manage_parameters.coffee_blooming_time = true;
      espresso.manage_parameters.brew_temperature = true;
      preparation = filter;
      otherMethods = { espresso };
      sendPreparation();
      fixture.detectChanges();
      expect(labels()).toContain('BREW_DATA_COFFEE_BLOOMING_TIME');

      preparationSaves.update((saves) => saves + 1);
      const select = fixture.debugElement
        .queryAll(By.directive(NgModel))
        .find(
          (_field) =>
            (_field.nativeElement as { label?: string }).label ===
            'BREW_DATA_PREPARATION_METHOD',
        );
      select.injector.get(NgModel).viewToModelUpdate('espresso');
      fixture.detectChanges();

      expect(brew.method_of_preparation).toBe('espresso');
      expect(labels()).toContain('BREW_DATA_BREW_TEMPERATURE');
      expect(labels()).not.toContain('BREW_DATA_COFFEE_BLOOMING_TIME');
    });

    /** As on opening the form, which connects the devices of the graph. */
    function devicesConnected(): void {
      component['graphDevices'] = {
        graph: component.brewBrewingGraphEl,
        espresso: false,
      };
    }

    it('keeps the graph and its devices for a method without timed fields', () => {
      devicesConnected();
      preparation.use_custom_parameters = true;
      for (const key of Object.keys(preparation.manage_parameters)) {
        switchesOf(preparation)[key] = false;
      }

      chooseMethod();
      expect(() => fixture.detectChanges()).not.toThrow();

      expect(component.brewBrewingGraphEl as unknown).toBe(graph());
      expect(BrewBrewingGraphStubComponent.created).toBe(1);
      expect(graph().instance).not.toHaveBeenCalled();
      expect(blocksCard().querySelector('brew-timer')).not.toBeNull();
    });

    it('shows the scale button of a field with the graph, also after a change of method', () => {
      TestBed.inject(DeviceState).setScale(new SayingScale());
      layOut(['grind_weight']);
      const scaleButton = (): Element | null =>
        (fixture.nativeElement as HTMLElement).querySelector(
          'ion-button[aria-label="A11Y.SET_GRIND_DOSE_FROM_SCALE"]',
        );
      expect(scaleButton()).not.toBeNull();

      chooseMethod();
      expect(() => fixture.detectChanges()).not.toThrow();
      expect(scaleButton()).not.toBeNull();
    });

    it('switches a graph that stays from filter to espresso', () => {
      devicesConnected();

      chooseMethod(PREPARATION_STYLE_TYPE.ESPRESSO);
      fixture.detectChanges();

      expect(graph().preparationChanged).toHaveBeenCalledTimes(1);
      expect(graph().instance).not.toHaveBeenCalled();
      expect(BrewBrewingGraphStubComponent.created).toBe(1);
    });

    it('leaves the graph alone for another filter method', () => {
      devicesConnected();

      chooseMethod();
      fixture.detectChanges();

      expect(graph().preparationChanged).not.toHaveBeenCalled();
      expect(graph().instance).not.toHaveBeenCalled();
    });
  });

  it('offers the download of the graph once the graph holds a curve', () => {
    const download = (): Element | null =>
      (fixture.nativeElement as HTMLElement).querySelector(
        'ion-button[aria-label="A11Y.DOWNLOAD_FLOW_PROFILE"]',
      );
    expect(download()).toBeNull();

    // As after the stored curve of the edited brew was read, outside a check.
    const { recorder } = session()().parts;
    const flow = new BrewFlow();
    flow.pressureFlow.push({
      timestamp: '08:00:00.000',
      brew_time: '0',
      actual_pressure: 9,
      old_pressure: 0,
    });
    recorder.load(flow);
    expect(() => fixture.detectChanges()).not.toThrow();
    expect(download()).not.toBeNull();

    recorder.load(new BrewFlow());
    fixture.detectChanges();
    expect(download()).toBeNull();
  });

  it('suggests the pressure profiles and coffee types of the stored brews, the newest first', () => {
    const stored = (
      unix_timestamp: number,
      pressure_profile: string,
      coffee_type: string,
    ) => {
      const brew = new Brew();
      brew.config.unix_timestamp = unix_timestamp;
      return Object.assign(brew, { pressure_profile, coffee_type });
    };
    const brewStorage = TestBed.inject(
      UIBrewStorage,
    ) as jasmine.SpyObj<UIBrewStorage>;
    brewStorage.getAllEntries.and.returnValue([
      stored(100, 'Classic', 'Lungo'),
      stored(200, 'Turbo ', 'Lungo'),
      new Brew(),
    ]);

    expect(component.storedPressureProfiles()).toEqual(['Turbo', 'Classic']);
    expect(component.storedCoffeeTypes()).toEqual(['Lungo']);
  });
});
