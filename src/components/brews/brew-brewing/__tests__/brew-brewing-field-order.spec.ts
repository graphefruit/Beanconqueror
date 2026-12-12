import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  computed,
  CUSTOM_ELEMENTS_SCHEMA,
  EventEmitter,
  Input,
  NO_ERRORS_SCHEMA,
  OnDestroy,
  Output,
  provideZonelessChangeDetection,
  Signal,
  signal,
  WritableSignal,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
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

import { TranslateModule, TranslatePipe } from '@ngx-translate/core';
import moment from 'moment';
import { EMPTY, Subject } from 'rxjs';

import {
  BREW_FORM_FIELDS,
  BrewFieldLayout,
} from '../../../../brew-session/rules/brewFieldLayout';
import { Brew } from '../../../../classes/brew/brew';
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
import { BrewUsageStore } from '../../../../stores/brews/brew-usage.store';
import { MillStore } from '../../../../stores/mills/mill.store';
import { createMockUISettingsStorage } from '../../../../test-utils';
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
  public static scaleConnected = false;

  @Input() public isEdit: boolean;
  @Input() public brewComponent: BrewBrewingComponent;
  @Input() public data: Brew;
  @Output() public dataChange = new EventEmitter<Brew>();

  public uiSmartScaleConnected = BrewBrewingGraphStubComponent.scaleConnected;
  public readonly instance = jasmine.createSpy('instance').and.resolveTo();
  public readonly preparationChanged = jasmine.createSpy('preparationChanged');
  public readonly hasFlowProfile = signal(false);
  public flow_profile_raw = {
    weight: [],
    pressureFlow: [],
    temperatureFlow: [],
  };

  constructor() {
    BrewBrewingGraphStubComponent.created++;
  }

  public shallFlowProfileBeHidden(): boolean {
    return true;
  }

  public ngOnDestroy(): void {
    BrewBrewingGraphStubComponent.destroyed++;
  }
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
  let settingsEvents: Subject<unknown>;
  let preparationEvents: Subject<unknown>;
  /** The preparation select reports a newly chosen method through these. */
  let preparationSelections: Subject<unknown>;
  /** The layout a test sets in place of the one of the settings. */
  let layout: WritableSignal<BrewFieldLayout | undefined>;
  /** Which sections are shown, whatever the parameters say. */
  let sections: Record<'before' | 'while' | 'after', WritableSignal<boolean>>;

  beforeEach(async () => {
    settings = new Settings();
    for (const key of Object.keys(settings.manage_parameters)) {
      (settings.manage_parameters as any)[key] = false;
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
    BrewBrewingGraphStubComponent.scaleConnected = false;
    BrewBrewingGraphStubComponent.destroyed = 0;

    settingsEvents = new Subject();
    preparationEvents = new Subject();
    preparationSelections = new Subject();
    const mockUISettingsStorage = createMockUISettingsStorage();
    mockUISettingsStorage.getSettings.and.returnValue(settings);
    mockUISettingsStorage.attachOnEvent.and.returnValue(settingsEvents);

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
      imports: [BrewBrewingComponent, TranslateModule.forRoot()],
      providers: [
        provideZonelessChangeDetection(),
        { provide: UISettingsStorage, useValue: mockUISettingsStorage },
        {
          provide: UIPreparationStorage,
          useValue: jasmine.createSpyObj('UIPreparationStorage', {
            getAllEntries: [],
            attachOnEvent: preparationEvents,
          }),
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
        { provide: BrewUsageStore, useValue: { storedBrewsOf: () => [] } },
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
            on: preparationSelections,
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
          useValue: jasmine.createSpyObj('Platform', ['is']),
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
    // The sections are shown or hidden by the tests themselves.
    sections = {
      before: signal(false),
      while: signal(true),
      after: signal(false),
    };
    Object.assign(component, {
      uiShowSectionBeforeBrew: sections.before,
      uiShowSectionWhileBrew: sections.while,
      uiShowSectionAfterBrew: sections.after,
    });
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
    spyOn(brew, 'getPreparation').and.callFake(() => preparation);
    component.data = brew;
    fixture.detectChanges();
  });

  /** The card of a section, by its title. */
  function card(_title: string): HTMLElement {
    const cards: HTMLElement[] = Array.from(
      fixture.nativeElement.querySelectorAll('ion-card'),
    );
    return cards.find((element) =>
      element.querySelector('.ion-title')?.textContent.includes(_title),
    );
  }

  /** The rows of a section in the order of the markup. */
  function rows(_title: string): Element[] {
    return Array.from(card(_title).children).filter(
      (row) =>
        !row.querySelector('.ion-title') &&
        !row.classList.contains('last-item'),
    );
  }

  /** The label of the field in each row, or the tag of a row without one. */
  function labels(_title: string): string[] {
    return rows(_title).map((row) => {
      // A timer labels the input it renders.
      const field = row.querySelector<Element & { label?: string }>(
        'ion-input, ion-select, brew-timer',
      );
      return field?.label ?? row.tagName.toLowerCase();
    });
  }

  function graph(): BrewBrewingGraphStubComponent {
    return fixture.debugElement.query(
      By.directive(BrewBrewingGraphStubComponent),
    ).componentInstance as BrewBrewingGraphStubComponent;
  }

  /**
   * Lays the form out with these fields alone. The graph is part of every
   * layout of the form, which renders the fields while brewing around it.
   */
  function layOut(_fields: Partial<BrewFieldLayout>): void {
    layout.set({ before: [], while: ['graph'], after: [], ..._fields });
    fixture.detectChanges();
  }

  /** How many rows the form renders before and after the graph. */
  function rowsAroundGraph(): { before: number; after: number } {
    const tags = rows('BREW_HEADER_WHILE_BREW').map((row) =>
      row.tagName.toLowerCase(),
    );
    const graphAt = tags.indexOf('brew-brewing-graph');
    return { before: graphAt, after: tags.length - graphAt - 1 };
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
    component.setChoosenPreparation();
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

  /** Sorts a timer before or after the graph, as saved in the settings. */
  function sortToSideOfGraph(
    _stored: StoredTimer,
    _side: 'before' | 'after',
  ): void {
    // The graph is placed with the brew time, which has the order 2.
    settings.brew_order.while[_stored.parameter] = _side === 'before' ? 0 : 9;
    settingsEvents.next({ type: 'UPDATE' });
    fixture.detectChanges();

    const shown = labels('BREW_HEADER_WHILE_BREW');
    expect(shown).toContain(_stored.label);
    expect(
      shown.indexOf(_stored.label) < shown.indexOf('brew-brewing-graph')
        ? 'before'
        : 'after',
    )
      .withContext(_stored.name)
      .toBe(_side);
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

  it('renders the fields while brewing in the configured order, the graph with the brew time', () => {
    expect(labels('BREW_HEADER_WHILE_BREW')).toEqual([
      'BREW_DATA_TEMPERATURE_TIME',
      'brew-brewing-graph',
      'BREW_DATA_TIME',
      'BREW_DATA_COFFEE_BLOOMING_TIME',
    ]);
    // The component reaches the graph and the timers inside the layout.
    expect(component.brewBrewingGraphEl).toBe(graph() as any);
    expect(component.timer).toBeDefined();
    expect(component.brewTemperatureTime).toBeDefined();
    expect(component.brewCoffeeBloomingTime).toBeDefined();
    // The section header reads the graph.
    expect(
      card('BREW_HEADER_WHILE_BREW').querySelector(
        'ion-button[aria-label="A11Y.MAXIMIZE_CONTROLS"]',
      ),
    ).not.toBeNull();
  });

  it('keeps the graph and the brew timer when the settings change while brewing', () => {
    const graphBefore = graph();
    const timerBefore = fixture.nativeElement.querySelector('brew-timer');

    // Another part of the app sorts and switches parameters and saves.
    settings.brew_order.while.brew_temperature_time = 5;
    settings.manage_parameters.coffee_blooming_time = false;
    settingsEvents.next({ type: 'UPDATE' });
    fixture.detectChanges();

    expect(labels('BREW_HEADER_WHILE_BREW')).toEqual([
      'brew-brewing-graph',
      'BREW_DATA_TIME',
      'BREW_DATA_TEMPERATURE_TIME',
    ]);
    expect(graph()).toBe(graphBefore);
    expect(BrewBrewingGraphStubComponent.created).toBe(1);
    expect(BrewBrewingGraphStubComponent.destroyed).toBe(0);
    expect(fixture.nativeElement.querySelector('brew-timer')).toBe(timerBefore);
  });

  it('keeps every field when settings are saved without a change of the layout', () => {
    const rowsBefore = rows('BREW_HEADER_WHILE_BREW');

    settings.brew_rating = 10;
    settingsEvents.next({ type: 'UPDATE' });
    fixture.detectChanges();

    const rowsAfter = rows('BREW_HEADER_WHILE_BREW');
    expect(rowsAfter.length).toBe(rowsBefore.length);
    for (const [index, row] of rowsAfter.entries()) {
      expect(row).toBe(rowsBefore[index]);
    }
    expect(BrewBrewingGraphStubComponent.created).toBe(1);
  });

  it('lays out the fields of a newly chosen preparation with custom parameters', () => {
    const graphBefore = graph();
    const custom = new Preparation();
    custom.style_type = PREPARATION_STYLE_TYPE.ESPRESSO;
    custom.use_custom_parameters = true;
    for (const key of Object.keys(custom.manage_parameters)) {
      (custom.manage_parameters as any)[key] = false;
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
    sections.before.set(true);

    component.setChoosenPreparation();
    fixture.detectChanges();

    expect(labels('BREW_HEADER_BEFORE_BREW')).toEqual([
      'BREW_DATA_BREW_TEMPERATURE',
      'BREW_DATA_GRIND_WEIGHT',
    ]);
    expect(labels('BREW_HEADER_WHILE_BREW')).toEqual([
      'BREW_DATA_COFFEE_FIRST_DRIP_TIME',
      'brew-brewing-graph',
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
      (preparation.manage_parameters as any)[key] = false;
    }
    component.setChoosenPreparation();
    sections.after.set(true);
    fixture.detectChanges();
    expect(labels('BREW_HEADER_AFTER_BREW')).toEqual([]);

    preparation.manage_parameters.tds = true;
    preparationEvents.next({ type: 'UPDATE' });
    fixture.detectChanges();

    expect(labels('BREW_HEADER_AFTER_BREW')).toEqual(['BREW_DATA_TDS']);
  });

  describe('rating', () => {
    function ratingSlider(): HTMLIonRangeElement {
      sections.after.set(true);
      layOut({ after: ['rating'] });
      return card('BREW_HEADER_AFTER_BREW').querySelector('ion-range');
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
      settingsEvents.next(undefined);

      const slider = ratingSlider();

      expect(slider.step).toBe(0.5);
      expect(slider.querySelector('ngx-stars')).not.toBeNull();
    });

    it('rates in finer steps as a number without stars', () => {
      settings.brew_rating_steps = 0.25;
      settingsEvents.next(undefined);

      const slider = ratingSlider();

      expect(slider.step).toBe(0.25);
      expect(slider.querySelector('ngx-stars')).toBeNull();
    });
  });

  it('renders every field that can be laid out before and after brewing', () => {
    // No grinder is chosen, so the fields that depend on it are shown.
    sections.before.set(true);
    sections.after.set(true);
    const titles = {
      before: 'BREW_HEADER_BEFORE_BREW',
      after: 'BREW_HEADER_AFTER_BREW',
    };

    for (const section of ['before', 'after'] as const) {
      for (const { key } of BREW_FORM_FIELDS[section]) {
        layOut({ [section]: [key] });
        const withField = rows(titles[section]).length;
        layOut({});
        const withoutField = rows(titles[section]).length;

        expect(withField)
          .withContext(`${key} ${section} brewing`)
          .toBeGreaterThan(withoutField);
      }
    }
  });

  it('renders every field that can be laid out while brewing, on either side of the graph', () => {
    // The graph is not repeated with the fields: it is always rendered once.
    layOut({});
    expect(rowsAroundGraph()).toEqual({ before: 0, after: 0 });

    for (const { key } of BREW_FORM_FIELDS.while) {
      if (key === 'graph') {
        continue;
      }
      layOut({ while: [key, 'graph'] });
      const sortedBefore = rowsAroundGraph();
      layOut({ while: ['graph', key] });
      const sortedAfter = rowsAroundGraph();

      expect(sortedBefore.before)
        .withContext(`${key} before the graph`)
        .toBeGreaterThan(0);
      expect(sortedBefore.after).withContext(`${key} before the graph`).toBe(0);
      expect(sortedAfter.before).withContext(`${key} after the graph`).toBe(0);
      expect(sortedAfter.after)
        .withContext(`${key} after the graph`)
        .toBeGreaterThan(0);
    }
  });

  for (const stored of STORED_TIMERS) {
    it(`shows the stored ${stored.name} when its timer changes sides at the graph`, () => {
      chooseEspressoMethod();
      sortToSideOfGraph(stored, 'before');
      storeTimes();

      // The fields on either side of the graph are rendered apart, so a
      // timer that changes sides is created anew.
      sortToSideOfGraph(stored, 'after');
      expectStoredTimeShown(stored, 'sorted after the graph');

      sortToSideOfGraph(stored, 'before');
      expectStoredTimeShown(stored, 'sorted before the graph again');
    });

    it(`shows the stored ${stored.name} when its timer is shown again`, () => {
      chooseEspressoMethod();
      storeTimes();

      settings.manage_parameters[stored.parameter] = false;
      settingsEvents.next({ type: 'UPDATE' });
      fixture.detectChanges();
      expect(labels('BREW_HEADER_WHILE_BREW')).not.toContain(stored.label);
      expect(stored.timer()).toBeUndefined();

      settings.manage_parameters[stored.parameter] = true;
      settingsEvents.next({ type: 'UPDATE' });
      fixture.detectChanges();
      expect(labels('BREW_HEADER_WHILE_BREW')).toContain(stored.label);
      expectStoredTimeShown(stored, 'shown again');
    });
  }

  it('shows the stored times in the timers of a newly chosen preparation with its own sort order', () => {
    // The last brew had a first drip time, which a filter method hides.
    storeTimes();
    const filter = preparation;
    expect(labels('BREW_HEADER_WHILE_BREW')).toEqual([
      'BREW_DATA_TEMPERATURE_TIME',
      'brew-brewing-graph',
      'BREW_DATA_TIME',
      'BREW_DATA_COFFEE_BLOOMING_TIME',
    ]);

    // This one sorts the bloom time first and the temperature time last,
    // and shows the first drip time by its custom parameters.
    const custom = new Preparation();
    custom.style_type = PREPARATION_STYLE_TYPE.POUR_OVER;
    custom.use_custom_parameters = true;
    for (const key of Object.keys(custom.manage_parameters)) {
      (custom.manage_parameters as any)[key] = false;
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
    component.setChoosenPreparation();
    fixture.detectChanges();

    expect(labels('BREW_HEADER_WHILE_BREW')).toEqual([
      'BREW_DATA_COFFEE_BLOOMING_TIME',
      'BREW_DATA_COFFEE_FIRST_DRIP_TIME',
      'brew-brewing-graph',
      'BREW_DATA_TIME',
      'ion-item',
      'BREW_DATA_TEMPERATURE_TIME',
    ]);
    for (const stored of STORED_TIMERS) {
      expectStoredTimeShown(stored, 'preparation with its own sort order');
    }

    preparation = filter;
    component.setChoosenPreparation();
    fixture.detectChanges();

    expect(labels('BREW_HEADER_WHILE_BREW')).toEqual([
      'BREW_DATA_TEMPERATURE_TIME',
      'brew-brewing-graph',
      'BREW_DATA_TIME',
      'BREW_DATA_COFFEE_BLOOMING_TIME',
    ]);
    const [temperatureTime, bloomTime] = STORED_TIMERS;
    expectStoredTimeShown(temperatureTime, 'first preparation again');
    expectStoredTimeShown(bloomTime, 'first preparation again');
  });
  it('shows the stored grind time when its timer is shown again', () => {
    sections.before.set(true);
    settings.manage_parameters.mill_timer = true;
    brew.mill_timer = 12;
    brew.mill_timer_milliseconds = 340;
    settingsEvents.next({ type: 'UPDATE' });
    fixture.detectChanges();

    settings.manage_parameters.mill_timer = false;
    settingsEvents.next({ type: 'UPDATE' });
    fixture.detectChanges();
    expect(component.brewMillTimer).toBeUndefined();

    settings.manage_parameters.mill_timer = true;
    settingsEvents.next({ type: 'UPDATE' });
    fixture.detectChanges();
    const timer = component.brewMillTimer;
    expect(moment(timer.displayingTime).format('mm:ss.SSS')).toBe('00:12.340');
    expect([timer.getSeconds(), timer.getMilliseconds()]).toEqual([12, 340]);
  });

  it('gives the brew timer the stored brew time to start with', () => {
    brew.brew_time = 42;
    brew.brew_time_milliseconds = 7;
    settings.manage_parameters.brew_time = false;
    settingsEvents.next({ type: 'UPDATE' });
    fixture.detectChanges();
    settings.manage_parameters.brew_time = true;
    settingsEvents.next({ type: 'UPDATE' });
    fixture.detectChanges();

    // The brew timer is inert here; its own test shows the time it gets.
    const timer = fixture.nativeElement.querySelector('brew-timer') as {
      initialSeconds?: number;
      initialMilliseconds?: number;
    };
    expect([timer.initialSeconds, timer.initialMilliseconds]).toEqual([42, 7]);
  });

  describe('choosing a method that shows the section while brewing again', () => {
    beforeEach(() => {
      // It reads the tools of the method a moment later.
      spyOn(component, 'resetPreparationTools').and.stub();
      component.preparationMethodFocused();
    });

    /** The select reports the method; the sections follow its parameters. */
    function chooseMethod(
      _whileShown: boolean,
      _style = PREPARATION_STYLE_TYPE.POUR_OVER,
    ): void {
      preparation.style_type = _style;
      (component.setUIParams as jasmine.Spy).and.callFake(() => {
        sections.while.set(_whileShown);
      });
      preparationSelections.next(undefined);
    }

    /** As on opening the form, which connects the devices of the graph. */
    function devicesConnected(): void {
      component['graphDevices'] = {
        graph: component.brewBrewingGraphEl,
        espresso: false,
      };
    }

    it('connects the devices of the new graph as on opening the form', () => {
      sections.while.set(false);
      fixture.componentRef.injector.get(ChangeDetectorRef).markForCheck();
      fixture.detectChanges();
      expect(component.brewBrewingGraphEl).toBeUndefined();
      devicesConnected();

      chooseMethod(true);
      // The fields that read the graph are rendered again within the same
      // check that renders it, so nothing changed after being checked.
      expect(() => fixture.detectChanges()).not.toThrow();

      expect(component.brewBrewingGraphEl).toBeDefined();
      expect(graph().instance).toHaveBeenCalledTimes(1);
      expect(graph().preparationChanged).not.toHaveBeenCalled();
      expect(BrewBrewingGraphStubComponent.created).toBe(2);
      fixture.detectChanges();
      expect(graph().instance).toHaveBeenCalledTimes(1);
      expect(BrewBrewingGraphStubComponent.created).toBe(2);
    });

    it('shows the scale button before brewing only with the graph, in the same check', () => {
      BrewBrewingGraphStubComponent.scaleConnected = true;
      graph().uiSmartScaleConnected = true;
      sections.before.set(true);
      layOut({ before: ['grind_weight'] });
      const scaleButton = (): Element | null =>
        (fixture.nativeElement as HTMLElement).querySelector(
          'ion-button[aria-label="A11Y.SET_GRIND_DOSE_FROM_SCALE"]',
        );
      expect(scaleButton()).not.toBeNull();

      chooseMethod(false);
      expect(() => fixture.detectChanges()).not.toThrow();
      expect(component.brewBrewingGraphEl).toBeUndefined();
      expect(scaleButton()).toBeNull();

      component.preparationMethodFocused();
      chooseMethod(true);
      expect(() => fixture.detectChanges()).not.toThrow();
      expect(scaleButton()).not.toBeNull();
    });

    it('switches a graph that stays from filter to espresso', () => {
      devicesConnected();

      chooseMethod(true, PREPARATION_STYLE_TYPE.ESPRESSO);
      fixture.detectChanges();

      expect(graph().preparationChanged).toHaveBeenCalledTimes(1);
      expect(graph().instance).not.toHaveBeenCalled();
      expect(BrewBrewingGraphStubComponent.created).toBe(1);
    });

    it('leaves the graph alone for another filter method', () => {
      devicesConnected();

      chooseMethod(true);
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
    graph().hasFlowProfile.set(true);
    expect(() => fixture.detectChanges()).not.toThrow();
    expect(download()).not.toBeNull();

    graph().hasFlowProfile.set(false);
    fixture.detectChanges();
    expect(download()).toBeNull();
  });

  it('suggests the pressure profiles and coffee types of the stored brews', () => {
    const stored = Object.assign(new Brew(), {
      pressure_profile: 'Turbo ',
      coffee_type: 'Lungo',
    });
    const brewStorage = TestBed.inject(
      UIBrewStorage,
    ) as jasmine.SpyObj<UIBrewStorage>;
    brewStorage.getAllEntries.and.returnValue([stored, new Brew()]);

    expect(component.storedPressureProfiles()).toEqual(['Turbo']);
    expect(component.storedCoffeeTypes()).toEqual(['Lungo']);
  });

  it('suggests the vessels of the stored brews with their weight', () => {
    const stored = Object.assign(new Brew(), {
      vessel_name: 'Carafe',
      vessel_weight: 300,
    });
    const brewStorage = TestBed.inject(
      UIBrewStorage,
    ) as jasmine.SpyObj<UIBrewStorage>;
    brewStorage.getAllEntries.and.returnValue([stored, new Brew()]);

    expect(component.storedVessels()).toEqual([
      { name: 'Carafe', weight: 300 },
    ]);
    expect(component.vesselLabel(component.storedVessels()[0])).toBe(
      'Carafe – 300 g',
    );
  });
});
