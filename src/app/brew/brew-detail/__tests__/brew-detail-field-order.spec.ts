import { DecimalPipe, KeyValuePipe, NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  CUSTOM_ELEMENTS_SCHEMA,
  input,
  NO_ERRORS_SCHEMA,
  OnDestroy,
  provideZonelessChangeDetection,
  Signal,
  signal,
  WritableSignal,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';

import { AlertController, ModalController, Platform } from '@ionic/angular';

import {
  provideTranslateService,
  TranslatePipe,
  TranslateService,
} from '@ngx-translate/core';
import { Chart, registerables } from 'chart.js';
import moment from 'moment';

import 'moment/locale/de';

import de from '../../../../assets/i18n/de.json';
import {
  BREW_DETAIL_FIELDS,
  BrewFieldLayout,
} from '../../../../brew-session/rules/brewFieldLayout';
import { Bean } from '../../../../classes/bean/bean';
import { Brew } from '../../../../classes/brew/brew';
import { BrewFlow } from '../../../../classes/brew/brewFlow';
import { Mill } from '../../../../classes/mill/mill';
import { Preparation } from '../../../../classes/preparation/preparation';
import { PreparationDeviceType } from '../../../../classes/preparationDevice';
import { SanremoYOUParams } from '../../../../classes/preparationDevice/sanremo/sanremoYOUDevice';
import { Settings } from '../../../../classes/settings/settings';
import { FlowProfileReader } from '../../../../components/brews/graph/flow-profile-reader.service';
import { ItemButtonDirective } from '../../../../directive/item-button.directive';
import { BREW_QUANTITY_TYPES_ENUM } from '../../../../enums/brews/brewQuantityTypes';
import { SanremoYOUMode } from '../../../../enums/preparationDevice/sanremo/sanremoYOUMode';
import { PREPARATION_STYLE_TYPE } from '../../../../enums/preparations/preparationStyleTypes';
import { BrewFunction } from '../../../../pipes/brew/brewFunction';
import { FormatDatePipe } from '../../../../pipes/formatDate';
import { MillFunction } from '../../../../pipes/mill/millFunction';
import { ToFixedPipe } from '../../../../pipes/toFixed';
import { ShareService } from '../../../../services/shareService/share-service.service';
import { UIAlert } from '../../../../services/uiAlert';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIBeanHelper } from '../../../../services/uiBeanHelper';
import { UIBrewHelper } from '../../../../services/uiBrewHelper';
import { UIExcel } from '../../../../services/uiExcel';
import { UIFileHelper } from '../../../../services/uiFileHelper';
import { UIHelper } from '../../../../services/uiHelper';
import { UILog } from '../../../../services/uiLog';
import { UIMillHelper } from '../../../../services/uiMillHelper';
import { UIPreparationHelper } from '../../../../services/uiPreparationHelper';
import { UISettingsStorage } from '../../../../services/uiSettingsStorage';
import { VisualizerService } from '../../../../services/visualizerService/visualizer-service.service';
import { BrewCommands } from '../../../../stores/brews/brew-commands';
import { PreparationStore } from '../../../../stores/preparations/preparation.store';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { createMockUISettingsStorage } from '../../../../test-utils';
import { VesselTextPipe } from '../../../vessel/vessel-text.pipe';
import { BrewDetailComponent } from '../brew-detail.component';

/** Stands in for the graph of the flow profile and counts its instances. */
@Component({
  selector: 'app-brew-graph-view',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '',
})
class BrewGraphViewStubComponent implements OnDestroy {
  public static created = 0;
  public static destroyed = 0;

  public readonly flow = input<BrewFlow | null>(null);
  public readonly reference = input<BrewFlow | null>(null);

  constructor() {
    BrewGraphViewStubComponent.created++;
  }

  public ngOnDestroy(): void {
    BrewGraphViewStubComponent.destroyed++;
  }
}

/**
 * The brew details render their fields in the configured order, so screen
 * readers meet them as they are shown. Uses the real template with the
 * Ionic elements left inert.
 */
describe('BrewDetailComponent field order', () => {
  let component: BrewDetailComponent;
  let fixture: ComponentFixture<BrewDetailComponent>;
  let settings: Settings;
  let preparation: Preparation;
  /** Stand in for the stores; a set tells that the objects changed in place. */
  let storedSettings: WritableSignal<Settings>;
  let preparations: WritableSignal<Preparation[]>;
  let uiBrewHelper: jasmine.SpyObj<UIBrewHelper>;
  /** The layout a test sets in place of the one of the settings. */
  let layout: WritableSignal<BrewFieldLayout | undefined>;
  let flow: BrewFlow;

  beforeEach(async () => {
    flow = new BrewFlow();
    settings = new Settings();
    settings.manage_parameters.brew_temperature_time = true;
    Object.assign(settings.brew_order.before, { brew_temperature: 0 });
    Object.assign(settings.brew_order.while, { brew_temperature_time: 5 });
    preparation = new Preparation();
    preparation.config.uuid = 'pour-over';
    preparation.style_type = PREPARATION_STYLE_TYPE.POUR_OVER;
    BrewGraphViewStubComponent.created = 0;
    BrewGraphViewStubComponent.destroyed = 0;

    storedSettings = signal(settings, { equal: () => false });
    preparations = signal([preparation], { equal: () => false });
    const mockUISettingsStorage = createMockUISettingsStorage();
    mockUISettingsStorage.getSettings.and.returnValue(settings);
    // Brews format their times with the settings of the storage instance.
    spyOn(UISettingsStorage, 'getInstance').and.returnValue(
      mockUISettingsStorage,
    );
    spyOn(Brew.prototype, 'getPreparation').and.callFake(() => preparation);
    spyOn(Brew.prototype, 'getBean').and.returnValue(new Bean());
    spyOn(Brew.prototype, 'getMill').and.returnValue(new Mill());

    const uiHelper = jasmine.createSpyObj('UIHelper', ['copyData']);
    uiHelper.copyData.and.callFake(
      (_data: Brew) => JSON.parse(JSON.stringify(_data)) as Brew,
    );
    uiBrewHelper = jasmine.createSpyObj('UIBrewHelper', {
      showCupping: false,
      editBrew: Promise.resolve(undefined),
      repeatBrew: Promise.resolve(),
    });

    TestBed.overrideComponent(BrewDetailComponent, {
      set: {
        imports: [
          BrewGraphViewStubComponent,
          DecimalPipe,
          KeyValuePipe,
          NgTemplateOutlet,
          TranslatePipe,
          FormatDatePipe,
          ToFixedPipe,
          BrewFunction,
          MillFunction,
          VesselTextPipe,
          ItemButtonDirective,
        ],
        schemas: [NO_ERRORS_SCHEMA],
      },
    });

    await TestBed.configureTestingModule({
      imports: [BrewDetailComponent],
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        { provide: UISettingsStorage, useValue: mockUISettingsStorage },
        { provide: SettingsStore, useValue: { settings: storedSettings } },
        { provide: PreparationStore, useValue: { entries: preparations } },
        { provide: UIBrewHelper, useValue: uiBrewHelper },
        { provide: UIHelper, useValue: uiHelper },
        {
          provide: UIAnalytics,
          useValue: jasmine.createSpyObj('UIAnalytics', ['trackEvent']),
        },
        {
          provide: UIExcel,
          useValue: jasmine.createSpyObj('UIExcel', ['exportBrewFlowProfile']),
        },
        {
          provide: UIBeanHelper,
          useValue: jasmine.createSpyObj('UIBeanHelper', ['detailBean']),
        },
        {
          provide: UIPreparationHelper,
          useValue: jasmine.createSpyObj('UIPreparationHelper', [
            'detailPreparation',
          ]),
        },
        {
          provide: UIMillHelper,
          useValue: jasmine.createSpyObj('UIMillHelper', ['detailMill']),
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
          provide: UILog,
          useValue: jasmine.createSpyObj('UILog', ['log', 'error']),
        },
        {
          provide: ShareService,
          useValue: jasmine.createSpyObj('ShareService', ['shareFile']),
        },
        { provide: VisualizerService, useValue: {} },
        {
          provide: FlowProfileReader,
          useValue: {
            read: () => Promise.resolve(flow),
            readReference: () =>
              Promise.resolve({ flow: null, missing: false }),
          },
        },
        {
          provide: BrewCommands,
          useValue: jasmine.createSpyObj('BrewCommands', ['cutFlow']),
        },
        {
          provide: ModalController,
          useValue: jasmine.createSpyObj('ModalController', [
            'create',
            'dismiss',
          ]),
        },
        {
          provide: AlertController,
          useValue: jasmine.createSpyObj('AlertController', ['create']),
        },
        {
          provide: Platform,
          useValue: jasmine.createSpyObj('Platform', ['is']),
        },
      ],
      schemas: [CUSTOM_ELEMENTS_SCHEMA],
    }).compileComponents();
  });

  beforeEach(async () => {
    fixture = TestBed.createComponent(BrewDetailComponent);
    component = fixture.componentInstance;
    // A test can lay the details out itself, to place a field whatever
    // decides whether it is shown. Until then the settings lay them out.
    const details = component as unknown as {
      brewFields: Signal<BrewFieldLayout>;
    };
    const laidOutBySettings = details.brewFields;
    layout = signal<BrewFieldLayout | undefined>(undefined);
    details.brewFields = computed(() => layout() ?? laidOutBySettings());

    const brew = new Brew();
    brew.flow_profile = 'brews/brew_flow_profile.json';
    brew.method_of_preparation = 'pour-over';
    fixture.componentRef.setInput('brew', brew);
    await component.ionViewDidEnter();
    fixture.detectChanges();
  });

  /** The rows of the fields, in the order of the markup. */
  function rows(): Element[] {
    const cards: HTMLElement[] = Array.from(
      fixture.nativeElement.querySelectorAll('ion-card.brew-fields'),
    );
    // A grid of values holds its fields in cells.
    return cards.flatMap((card) =>
      Array.from(
        card.querySelector(':scope > .grid')?.children ?? card.children,
      ).filter((row) => !row.classList.contains('last-item')),
    );
  }

  /** The labels of the rows of the fields, in the order of the markup. */
  function labels(): string[] {
    return rows().map(
      (row) =>
        row.querySelector('.field-label')?.textContent.trim() ??
        row.tagName.toLowerCase(),
    );
  }

  /** Lays the details out with these fields alone. */
  function layOut(_fields: BrewFieldLayout): void {
    layout.set(_fields);
    fixture.detectChanges();
  }

  function headings(): string[] {
    return Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll('[role=heading]'),
    ).map((heading) => heading.textContent.trim());
  }

  function graph(): BrewGraphViewStubComponent {
    return fixture.debugElement.query(By.directive(BrewGraphViewStubComponent))
      .componentInstance as BrewGraphViewStubComponent;
  }

  it('renders the fields in the configured order as one list, the creation date last', () => {
    expect(labels()).toEqual([
      'BREW_DATA_BREW_TEMPERATURE:',
      'BREW_DATA_BEAN_TYPE:',
      'BREW_INFORMATION_BREW_RATIO:',
      'BREW_CARD_GRIND_WEIGHT:',
      'BREW_DATA_MILL:',
      'BREW_DATA_GRIND_SIZE:',
      'BREW_DATA_PREPARATION_METHOD:',
      // The flow profile summary and the graph take the place of the brew
      // time.
      'ion-item',
      'app-brew-graph-view',
      'BREW_DATA_TIME:',
      'BREW_DATA_COFFEE_BLOOMING_TIME:',
      'BREW_DATA_TEMPERATURE_TIME / BREW_DATA_SURF_TIME:',
      'BREW_DATA_BREW_QUANTITY:',
      'BREW_DATA_BREW_BEVERAGE_QUANTITY:',
      'BREW_DATA_RATING:',
      'BREW_DATA_NOTES:',
      'BREW_CREATION_DATE',
    ]);
    // No sections any more.
    expect(headings()).toEqual([]);
    expect(graph().flow()).toBe(flow);
  });

  // Fields on one surface: a new card only where the machine stands between.
  it('shows ground coffee and water side by side with the ratio, and the ratio only there', () => {
    layout.set([
      'bean_type',
      'brew_ratio',
      'grind_weight',
      'brew_quantity',
      'brew_temperature',
    ]);
    fixture.detectChanges();

    const grid = fixture.nativeElement.querySelector('ion-card.value-grid');
    expect(
      [...grid.querySelectorAll('.field-label')].map((label: Element) =>
        label.textContent.trim(),
      ),
    ).toEqual([
      'BREW_CARD_GRIND_WEIGHT:',
      'BREW_DATA_BREW_QUANTITY:',
      'BREW_INFORMATION_BREW_RATIO:',
      'BREW_DATA_BREW_TEMPERATURE:',
    ]);
    // The last card is the grid, so the creation date gets a card of its own.
    expect(labels()).toEqual([
      'BREW_DATA_BEAN_TYPE:',
      'BREW_CARD_GRIND_WEIGHT:',
      'BREW_DATA_BREW_QUANTITY:',
      'BREW_INFORMATION_BREW_RATIO:',
      'BREW_DATA_BREW_TEMPERATURE:',
      'BREW_CREATION_DATE',
    ]);
  });

  it('keeps the fields in one card without a machine between them', () => {
    expect(
      (
        component as unknown as { brewFields: Signal<BrewFieldLayout> }
      ).brewFields(),
    ).toContain('blocks');
    expect(
      fixture.nativeElement.querySelectorAll('ion-card.brew-fields').length,
    ).toBe(1);
  });

  it('shows the graph of a brew that has one, whatever fields are switched on', () => {
    for (const key of Object.keys(settings.manage_parameters)) {
      (settings.manage_parameters as unknown as Record<string, boolean>)[key] =
        false;
    }
    storedSettings.set(settings);
    fixture.detectChanges();

    expect(labels()).toContain('app-brew-graph-view');
    expect(graph().flow()).toBe(flow);
  });

  it('opens bean, grinder and method as buttons, also with the keyboard', () => {
    const items = rows().filter((row) => row.getAttribute('role') === 'button');
    expect(
      items.map((row) => row.querySelector('.field-label')?.textContent.trim()),
    ).toEqual([
      'BREW_DATA_BEAN_TYPE:',
      'BREW_DATA_MILL:',
      'BREW_DATA_PREPARATION_METHOD:',
    ]);
    expect(items.every((row) => row.getAttribute('tabindex') === '0')).toBe(
      true,
    );

    for (const item of items) {
      item.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    }

    const calls = <T>(token: new (...args: never[]) => T, method: keyof T) =>
      (TestBed.inject(token)[method] as jasmine.Spy).calls.count();
    expect(calls(UIBeanHelper, 'detailBean')).toBe(1);
    expect(calls(UIMillHelper, 'detailMill')).toBe(1);
    expect(calls(UIPreparationHelper, 'detailPreparation')).toBe(1);
  });

  it('ends the coffee type label with a colon like its neighbours', () => {
    layOut(['coffee_type', 'coffee_concentration']);

    expect(labels()).toEqual([
      'BREW_DATA_COFFEE_TYPE:',
      'BREW_DATA_COFFEE_CONCENTRATION:',
      'BREW_CREATION_DATE',
    ]);
  });

  it('keeps the graph when the settings change while the details are open', () => {
    const graphBefore = graph();

    settings.brew_order.while.brew_temperature_time = 0;
    settings.manage_parameters.coffee_blooming_time = false;
    storedSettings.set(settings);
    fixture.detectChanges();

    const shown = labels();
    const timed = shown.indexOf(
      'BREW_DATA_TEMPERATURE_TIME / BREW_DATA_SURF_TIME:',
    );
    expect(shown.slice(timed, timed + 4)).toEqual([
      'BREW_DATA_TEMPERATURE_TIME / BREW_DATA_SURF_TIME:',
      'ion-item',
      'app-brew-graph-view',
      'BREW_DATA_TIME:',
    ]);
    expect(graph()).toBe(graphBefore);
    expect(BrewGraphViewStubComponent.created).toBe(1);
    expect(BrewGraphViewStubComponent.destroyed).toBe(0);
  });

  it('lays out the fields again when the preparation is saved', () => {
    preparation.use_custom_parameters = true;
    preparation.manage_parameters.brew_temperature = false;
    preparations.set([preparation]);
    fixture.detectChanges();

    expect(labels()).not.toContain('BREW_DATA_BREW_TEMPERATURE:');
  });

  it('lays out a brew whose preparation is gone with the settings', () => {
    preparations.set([]);
    fixture.detectChanges();

    expect(labels()).toContain('BREW_DATA_BREW_TEMPERATURE:');
  });

  it('lays out the fields of the preparation of an edited brew', async () => {
    const espresso = new Preparation();
    espresso.config.uuid = 'espresso';
    espresso.style_type = PREPARATION_STYLE_TYPE.ESPRESSO;
    preparations.set([preparation, espresso]);
    uiBrewHelper.editBrew.and.callFake(() => {
      preparation = espresso;
      const edited = new Brew();
      edited.method_of_preparation = 'espresso';
      return Promise.resolve(edited);
    });

    await component.edit();
    // Shown without a change detection of the test, as in the zoneless app.
    await fixture.whenStable();

    // Espresso has no amount of water.
    expect(labels()).not.toContain('BREW_DATA_BREW_QUANTITY:');
    expect(labels()).toContain('BREW_DATA_COFFEE_FIRST_DRIP_TIME:');
  });

  it('renders every field that can be laid out', () => {
    // Some fields only show what the brew has: besides its flow profile it
    // gets a bean with an age and a photo.
    component.data().getBean().roastingDate = '2026-03-01';
    component.data().config.unix_timestamp = Date.UTC(2026, 2, 8) / 1000;
    component.data().attachments = ['brew.jpg'];

    for (const { key } of BREW_DETAIL_FIELDS) {
      if (key === 'blocks') {
        // The machine, shown for a brew of a Sanremo YOU.
        continue;
      }
      layOut([key]);
      const withField = rows().length;
      layOut([]);
      const withoutField = rows().length;

      expect(withField).withContext(key).toBeGreaterThan(withoutField);
    }
  });
  it('draws the tasting chart once it is shown, anew for an edited brew', async () => {
    Chart.register(...registerables);
    const config = () => ({
      type: 'radar',
      data: { labels: ['A', 'B', 'C'], datasets: [{ data: [1, 2, 3] }] },
      options: { animation: false },
    });
    uiBrewHelper.showCupping.and.returnValue(true);
    const chartData = jasmine
      .createSpy('getCuppingChartData')
      .and.callFake(config);
    uiBrewHelper.getCuppingChartData = chartData;
    uiBrewHelper.editBrew.and.callFake(() => Promise.resolve(new Brew()));
    const canvas = () =>
      (fixture.nativeElement as HTMLElement).querySelector('canvas');

    // No timer: the chart is there with the first render of its canvas.
    await component.edit();
    await fixture.whenStable();
    const first = Chart.getChart(canvas());
    expect(first).toBeDefined();

    await component.edit();
    await fixture.whenStable();
    const second = Chart.getChart(canvas());
    expect(second).toBeDefined();
    expect(second).not.toBe(first);
    expect(chartData).toHaveBeenCalledTimes(2);
  });

  it('repeats and edits the shown brew while the details still open', async () => {
    const opening = TestBed.createComponent(BrewDetailComponent);
    const brew = new Brew();
    brew.config.uuid = 'shown-brew';
    brew.grind_weight = 18;
    opening.componentRef.setInput('brew', brew);
    // No ionViewDidEnter: the modal is still sliding in.

    await opening.componentInstance.repeat();
    await opening.componentInstance.edit();

    const repeated = uiBrewHelper.repeatBrew.calls.mostRecent().args[0];
    expect(repeated.config.uuid).toBe('shown-brew');
    expect(repeated.grind_weight).toBe(18);
    const edited = uiBrewHelper.editBrew.calls.mostRecent().args[0];
    expect(edited.config.uuid).toBe('shown-brew');
  });

  it('shows grams as g, also where an old brew stored the value gr', async () => {
    const shown = TestBed.createComponent(BrewDetailComponent);
    const brew = new Brew();
    brew.method_of_preparation = 'pour-over';
    brew.brew_quantity = 200;
    brew.brew_beverage_quantity = 40.3;
    brew.brew_beverage_quantity_type = 'gr' as BREW_QUANTITY_TYPES_ENUM;
    shown.componentRef.setInput('brew', brew);
    await shown.componentInstance.ionViewDidEnter();
    shown.detectChanges();

    const values = Array.from(
      (shown.nativeElement as HTMLElement).querySelectorAll('.field-value'),
    ).map((value) => value.textContent.replace(/\s+/g, ' ').trim());
    expect(values).toContain('200 g');
    expect(values).toContain('40.3 g');
    expect(shown.nativeElement.textContent).not.toContain('(gr)');
  });

  it('writes the values as the brew card does, the day in the format of the settings', async () => {
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', de);
    translate.use('de');
    const locale = moment.locale();
    moment.locale('de');
    settings.manage_parameters.mill_speed = true;
    settings.manage_parameters.rating = true;
    const shown = TestBed.createComponent(BrewDetailComponent);
    const brew = new Brew();
    brew.method_of_preparation = 'pour-over';
    brew.config.unix_timestamp = moment('2025-11-17T08:14:00').unix();
    brew.grind_weight = 18;
    brew.brew_quantity = 37.2;
    brew.brew_time = 224;
    brew.brew_temperature = 93;
    brew.mill_speed = 1200;
    shown.componentRef.setInput('brew', brew);
    await shown.componentInstance.ionViewDidEnter();
    await shown.whenStable();
    moment.locale(locale);

    const values = Array.from(
      (shown.nativeElement as HTMLElement).querySelectorAll('.field-value'),
    ).map((value) => value.textContent.trim());
    const _ = '\u00a0';
    expect(values).toEqual(
      jasmine.arrayContaining([
        `18${_}g`,
        `37,2${_}g`,
        `1${_}:${_}2,07`,
        '3:44',
        `93${_}°C`,
        `1.200${_}U/min`,
        'Nicht bewertet',
        `17.11.2025${_}08:14`,
      ]),
    );
  });

  it('names the place a Sanremo brew ran from', async () => {
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', {
      SANREMO_BREW: { PLACE: 'Place {{place}}' },
    });
    translate.use('en');
    const shown = TestBed.createComponent(BrewDetailComponent);
    const brew = new Brew();
    brew.preparationDeviceBrew.type = PreparationDeviceType.SANREMO_YOU;
    brew.preparationDeviceBrew.params = Object.assign(new SanremoYOUParams(), {
      selectedMode: SanremoYOUMode.SLOT_CONTROLLING,
      slot: 12,
    });
    shown.componentRef.setInput('brew', brew);
    await shown.componentInstance.ionViewDidEnter();
    shown.detectChanges();
    await shown.whenStable();

    expect(shown.nativeElement.textContent).toContain('Place 12');
    // The machine stands between the fields before and after it.
    expect(
      shown.nativeElement.querySelectorAll('ion-card.brew-fields').length,
    ).toBe(2);
  });
});
