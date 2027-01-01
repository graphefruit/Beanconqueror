import {
  ChangeDetectionStrategy,
  Component,
  CUSTOM_ELEMENTS_SCHEMA,
  input,
  signal,
  WritableSignal,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController, Platform } from '@ionic/angular';

import {
  provideTranslateService,
  TranslatePipe,
  TranslateService,
} from '@ngx-translate/core';
import moment from 'moment';

import de from '../../../../assets/i18n/de.json';
import { Bean } from '../../../../classes/bean/bean';
import { Brew } from '../../../../classes/brew/brew';
import { BrewFlow } from '../../../../classes/brew/brewFlow';
import { Mill } from '../../../../classes/mill/mill';
import { Preparation } from '../../../../classes/preparation/preparation';
import { PreparationDeviceType } from '../../../../classes/preparationDevice';
import { SanremoYOUParams } from '../../../../classes/preparationDevice/sanremo/sanremoYOUDevice';
import { Settings } from '../../../../classes/settings/settings';
import { BrewSourceRowComponent } from '../../../../components/brews/brew-source/brew-source-row.component';
import { FlowProfileReader } from '../../../../components/brews/graph/flow-profile-reader.service';
import { GraphButtonComponent } from '../../../../components/brews/graph/graph-button/graph-button.component';
import { ActionSheetComponent } from '../../../../components/ui/action-sheet/action-sheet.component';
import {
  CardHeartComponent,
  CardRatingComponent,
} from '../../../../components/ui/card-marks/card-marks.component';
import { CardValuesComponent } from '../../../../components/ui/card-values/card-values.component';
import { DetailBarComponent } from '../../../../components/ui/detail/detail-bar.component';
import { DetailGroupComponent } from '../../../../components/ui/detail/detail-group.component';
import { DetailHeadComponent } from '../../../../components/ui/detail/detail-head.component';
import { SaveLineComponent } from '../../../../components/ui/save-line/save-line.component';
import { ThumbComponent } from '../../../../components/ui/thumb/thumb.component';
import { BREW_ACTION } from '../../../../enums/brews/brewAction';
import { BREW_QUANTITY_TYPES_ENUM } from '../../../../enums/brews/brewQuantityTypes';
import { SanremoYOUMode } from '../../../../enums/preparationDevice/sanremo/sanremoYOUMode';
import { PREPARATION_STYLE_TYPE } from '../../../../enums/preparations/preparationStyleTypes';
import { ShareService } from '../../../../services/shareService/share-service.service';
import { TabletLayoutService } from '../../../../services/tabletLayout/tablet-layout.service';
import { UIAlert } from '../../../../services/uiAlert';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIBeanHelper } from '../../../../services/uiBeanHelper';
import { UIBrewHelper } from '../../../../services/uiBrewHelper';
import { UIExcel } from '../../../../services/uiExcel';
import { UIFileHelper } from '../../../../services/uiFileHelper';
import { UIGraphHelper } from '../../../../services/uiGraphHelper';
import { UIHelper } from '../../../../services/uiHelper';
import { UILog } from '../../../../services/uiLog';
import { UIMillHelper } from '../../../../services/uiMillHelper';
import { UIPreparationHelper } from '../../../../services/uiPreparationHelper';
import { UISettingsStorage } from '../../../../services/uiSettingsStorage';
import { VisualizerService } from '../../../../services/visualizerService/visualizer-service.service';
import { BrewCommands } from '../../../../stores/brews/brew-commands';
import { BrewListStore } from '../../../../stores/brews/brew-list.store';
import { PreparationStore } from '../../../../stores/preparations/preparation.store';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { createMockUISettingsStorage } from '../../../../test-utils';
import { CuppingViewSheetComponent } from '../../../cupping/cupping-view-sheet/cupping-view-sheet.component';
import { VesselWording } from '../../../vessel/vessel-wording';
import { BrewMenu } from '../../brew-menu';
import { BrewDetailComponent } from '../brew-detail.component';

@Component({
  selector: 'app-brew-graph-view',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '',
})
class BrewGraphViewStubComponent {
  public readonly flow = input<BrewFlow | null>(null);

  public readonly reference = input<BrewFlow | null>(null);
  public readonly marks = input<readonly unknown[]>([]);
}

@Component({
  selector: 'photo-view',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '',
})
class PhotoViewStubComponent {
  public readonly data = input<unknown>();
}

/**
 * The brew details: the head as the card of the brew, the values in topical
 * groups that follow the switched-on fields and not the order of the form,
 * linked values as buttons, the graph, the machine, the note and the sheet.
 * Translations are their keys.
 */
describe('BrewDetailComponent', () => {
  let fixture: ComponentFixture<BrewDetailComponent>;
  let component: BrewDetailComponent;
  let settings: Settings;
  let preparation: Preparation;
  let mill: Mill;
  let bean: Bean;
  let storedSettings: WritableSignal<Settings>;
  let rows: WritableSignal<{ uuid: string; raw: unknown }[]>;
  let uiBrewHelper: jasmine.SpyObj<UIBrewHelper>;
  let menu: jasmine.SpyObj<BrewMenu>;
  let modal: jasmine.SpyObj<ModalController>;

  function settingsWithAll(on: boolean): Settings {
    const all = new Settings();
    for (const key of Object.keys(all.manage_parameters)) {
      (all.manage_parameters as unknown as Record<string, boolean>)[key] = on;
    }
    all.date_format = 'DD.MM.YYYY';
    return all;
  }

  beforeEach(async () => {
    settings = settingsWithAll(true);
    preparation = new Preparation();
    preparation.config.uuid = 'pour-over';
    preparation.name = 'V60';
    preparation.style_type = PREPARATION_STYLE_TYPE.POUR_OVER;
    mill = new Mill();
    mill.config.uuid = 'mill';
    mill.name = 'Comandante';
    bean = new Bean();
    bean.config.uuid = 'bean';
    bean.name = 'Kiambu AA';
    bean.roaster = 'The Barn';
    storedSettings = signal(settings, { equal: () => false });
    rows = signal([]);
    const storage = createMockUISettingsStorage();
    storage.getSettings.and.returnValue(settings);
    spyOn(UISettingsStorage, 'getInstance').and.returnValue(storage);
    spyOn(Brew.prototype, 'getPreparation').and.callFake(() => preparation);
    spyOn(Brew.prototype, 'getBean').and.callFake(() => bean);
    spyOn(Brew.prototype, 'getMill').and.callFake(() => mill);
    uiBrewHelper = jasmine.createSpyObj<UIBrewHelper>('UIBrewHelper', {
      editBrew: Promise.resolve(undefined),
      cupBrew: Promise.resolve(),
    });
    menu = jasmine.createSpyObj<BrewMenu>('BrewMenu', {
      pick: Promise.resolve(undefined),
      run: Promise.resolve(),
    });
    modal = jasmine.createSpyObj<ModalController>('ModalController', [
      'create',
      'dismiss',
    ]);
    modal.dismiss.and.resolveTo(true);

    TestBed.overrideComponent(GraphButtonComponent, {
      set: {
        imports: [BrewGraphViewStubComponent],
        schemas: [CUSTOM_ELEMENTS_SCHEMA],
      },
    });
    TestBed.overrideComponent(BrewDetailComponent, {
      set: {
        imports: [
          TranslatePipe,
          BrewSourceRowComponent,
          GraphButtonComponent,
          PhotoViewStubComponent,
          CardValuesComponent,
          CardRatingComponent,
          CardHeartComponent,
          DetailBarComponent,
          DetailGroupComponent,
          DetailHeadComponent,
          SaveLineComponent,
          ThumbComponent,
        ],
        schemas: [CUSTOM_ELEMENTS_SCHEMA],
      },
    });
    await TestBed.configureTestingModule({
      imports: [BrewDetailComponent],
      providers: [
        provideTranslateService(),
        { provide: UISettingsStorage, useValue: storage },
        { provide: SettingsStore, useValue: { settings: storedSettings } },
        {
          provide: PreparationStore,
          useValue: { entries: signal([preparation]) },
        },
        { provide: BrewListStore, useValue: { rows } },
        { provide: BrewMenu, useValue: menu },
        { provide: TabletLayoutService, useValue: { tablet: () => false } },
        {
          provide: VesselWording,
          useValue: { grams: (value: number) => `${value} g` },
        },
        { provide: UIBrewHelper, useValue: uiBrewHelper },
        {
          provide: UIHelper,
          useValue: jasmine.createSpyObj('UIHelper', {
            copyData: undefined,
            copyToClipboard: undefined,
            openExternalWebpage: undefined,
          }),
        },
        {
          provide: UIAnalytics,
          useValue: jasmine.createSpyObj('UIAnalytics', ['trackEvent']),
        },
        { provide: UIExcel, useValue: {} },
        {
          provide: UIBeanHelper,
          useValue: jasmine.createSpyObj('UIBeanHelper', {
            detailBean: Promise.resolve(),
          }),
        },
        {
          provide: UIPreparationHelper,
          useValue: jasmine.createSpyObj('UIPreparationHelper', {
            detailPreparation: Promise.resolve(),
          }),
        },
        {
          provide: UIMillHelper,
          useValue: jasmine.createSpyObj('UIMillHelper', {
            detailMill: Promise.resolve(),
          }),
        },
        {
          provide: UIGraphHelper,
          useValue: jasmine.createSpyObj('UIGraphHelper', {
            detailBrewGraph: Promise.resolve(),
          }),
        },
        { provide: UIFileHelper, useValue: {} },
        {
          provide: UIAlert,
          useValue: jasmine.createSpyObj('UIAlert', {
            showMessage: Promise.resolve(),
          }),
        },
        { provide: UILog, useValue: jasmine.createSpyObj('UILog', ['error']) },
        {
          provide: ShareService,
          useValue: jasmine.createSpyObj('ShareService', {
            shareFile: Promise.resolve(true),
          }),
        },
        { provide: VisualizerService, useValue: {} },
        {
          provide: FlowProfileReader,
          useValue: {
            read: () => Promise.resolve(new BrewFlow()),
            readReference: () =>
              Promise.resolve({ flow: null, missing: false }),
          },
        },
        { provide: BrewCommands, useValue: {} },
        { provide: ModalController, useValue: modal },
        { provide: Platform, useValue: { is: () => false } },
      ],
    }).compileComponents();
    const uiHelper = TestBed.inject(UIHelper) as jasmine.SpyObj<UIHelper>;
    uiHelper.copyData.and.callFake(
      (data: unknown) => JSON.parse(JSON.stringify(data)) as never,
    );
  });

  /** A pour-over of Kiambu AA with a value in every field. */
  function fullBrew(): Brew {
    const brew = new Brew();
    brew.config.uuid = 'brew';
    brew.config.unix_timestamp = moment('2026-12-14T13:40:00').unix();
    brew.bean = 'bean';
    brew.mill = 'mill';
    brew.method_of_preparation = 'pour-over';
    brew.grind_weight = 15;
    brew.brew_quantity = 250;
    brew.brew_beverage_quantity = 220;
    brew.brew_time = 170;
    brew.brew_temperature = 94;
    brew.grind_size = '22';
    brew.mill_speed = 800;
    brew.mill_timer = 11;
    brew.tds = 1.35;
    brew.coffee_type = 'Filter';
    brew.rating = 4;
    brew.note = 'Saftig\nund klar';
    return brew;
  }

  async function show(brew: Brew): Promise<void> {
    fixture = TestBed.createComponent(BrewDetailComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('brew', brew);
    await component.ionViewDidEnter();
    await fixture.whenStable();
  }

  function root(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function headings(): string[] {
    return [...root().querySelectorAll('app-detail-group h3')].map((heading) =>
      heading.textContent.trim(),
    );
  }

  /** The labels of a group, by its heading key. */
  function labelsOf(group: string): string[] {
    return [
      ...root().querySelectorAll(
        `app-detail-group[data-group="${group}"] .bq-card-value-label`,
      ),
    ].map((label) =>
      (label.querySelector('[aria-hidden="true"]') ?? label).textContent.trim(),
    );
  }

  function button(name: string): HTMLButtonElement {
    if (name.startsWith('.')) {
      return root().querySelector<HTMLButtonElement>(name);
    }
    const found = [
      ...root().querySelectorAll<HTMLButtonElement>(
        'button:not([aria-hidden]), ion-button',
      ),
    ].find(
      (element) =>
        element.textContent.replace(/\s+/g, ' ').trim() === name ||
        element.getAttribute('aria-label') === name,
    );
    if (!found) {
      throw new Error(`no button ${name}`);
    }
    return found;
  }

  it('shows the values in topical groups under headings', async () => {
    await show(fullBrew());

    expect(headings()).toEqual([
      'BREW_DETAIL_GROUP_BEANS',
      'BREW_DETAIL_GROUP_RECIPE',
      'BREW_DETAIL_GROUP_GRIND',
      'BREW_DETAIL_GROUP_RESULT',
      'BREW_DETAIL_GROUP_EQUIPMENT',
      'DETAIL_GROUP_NOTE',
    ]);
    // Each group a region named by its heading.
    const group = root().querySelector('app-detail-group section');
    const heading = group.querySelector('h3');
    expect(group.getAttribute('aria-labelledby')).toBe(heading.id);
    expect(labelsOf('grind')).toEqual([
      'BREW_DATA_MILL',
      'BREW_DATA_GRIND_SIZE',
      'MILL_SPEED',
      'BREW_DATA_MILL_TIMER',
    ]);
    expect(labelsOf('result')).toEqual([
      'BREW_CARD_TDS',
      'BREW_CARD_EXTRACTION_YIELD',
      'BREW_DATA_COFFEE_TYPE',
      // Not cupped yet: the cell leads to cupping it.
      'BREW_HEADER_CUPPING',
    ]);
  });

  it('writes the recipe as the card does, dose with water and ratio with time in pairs', async () => {
    await show(fullBrew());

    expect(labelsOf('recipe')).toEqual([
      'BREW_CARD_DOSE_AMOUNT',
      'BREW_CARD_GRIND_WEIGHT',
      'BREW_CARD_AMOUNT',
      'BREW_CARD_RATIO_TIME',
      'BREW_CARD_RATIO',
      'BREW_DATA_TIME',
      'BREW_DATA_BREW_TEMPERATURE',
      // The second quantity as a value of its own.
      'BREW_DATA_BREW_BEVERAGE_QUANTITY',
    ]);
  });

  it('ignores the order the user set for the form', async () => {
    Object.assign(settings.brew_order.before, {
      brew_temperature: 0,
      grind_weight: 20,
    });
    storedSettings.set(settings);
    await show(fullBrew());

    expect(labelsOf('recipe')[0]).toBe('BREW_CARD_DOSE_AMOUNT');
    expect(labelsOf('recipe')).toContain('BREW_DATA_BREW_TEMPERATURE');
  });

  it('never shows a field that is switched off, and leaves out a group left empty', async () => {
    settings.manage_parameters.mill = false;
    settings.manage_parameters.grind_size = false;
    settings.manage_parameters.mill_speed = false;
    settings.manage_parameters.mill_timer = false;
    settings.manage_parameters.brew_temperature = false;
    settings.manage_parameters.note = false;
    storedSettings.set(settings);
    await show(fullBrew());

    expect(headings()).not.toContain('BREW_DETAIL_GROUP_GRIND');
    expect(headings()).not.toContain('DETAIL_GROUP_NOTE');
    expect(labelsOf('recipe')).not.toContain('BREW_DATA_BREW_TEMPERATURE');
  });

  it('shows the bean feed behind the speed, of a grinder that has one', async () => {
    const brew = fullBrew();
    brew.mill_feed = 60;
    mill.has_adjustable_feed = true;
    await show(brew);

    const labels = labelsOf('grind');
    expect(labels[labels.indexOf('MILL_SPEED') + 1]).toBe('MILL_FEED');
    expect(root().textContent).toMatch(/MILL_FEED\s*60/);
  });

  it('leaves out speed and time of a grinder that has neither', async () => {
    mill.has_adjustable_speed = false;
    mill.has_timer = false;
    await show(fullBrew());

    expect(labelsOf('grind')).toEqual([
      'BREW_DATA_MILL',
      'BREW_DATA_GRIND_SIZE',
    ]);
  });

  it('leaves out the method that an older version has switched off', async () => {
    settings.manage_parameters.method_of_preparation = false;
    storedSettings.set(settings);
    await show(fullBrew());
    expect(headings()).not.toContain('BREW_DETAIL_GROUP_EQUIPMENT');

    // A preparation with parameters of its own has a switch of its own.
    Object.assign(preparation.manage_parameters, settings.manage_parameters, {
      method_of_preparation: true,
    });
    preparation.use_custom_parameters = true;
    (
      TestBed.inject(PreparationStore).entries as WritableSignal<Preparation[]>
    ).set([preparation]);
    await fixture.whenStable();
    expect(labelsOf('equipment')).toEqual(['BREW_DATA_PREPARATION_METHOD']);
  });

  it('follows a preparation with parameters of its own while it is open', async () => {
    await show(fullBrew());
    preparation.use_custom_parameters = true;
    for (const key of Object.keys(preparation.manage_parameters)) {
      (preparation.manage_parameters as unknown as Record<string, boolean>)[
        key
      ] = false;
    }
    preparation.manage_parameters.tds = true;
    (
      TestBed.inject(PreparationStore).entries as WritableSignal<Preparation[]>
    ).set([preparation]);
    await fixture.whenStable();

    // The bean stays: it names the brew.
    expect(headings()).toEqual([
      'BREW_DETAIL_GROUP_BEANS',
      'BREW_DETAIL_GROUP_RESULT',
    ]);
  });

  it('heads the details with the bean, its roaster and age, day and time, rating and heart', async () => {
    bean.roastingDate = moment('2026-11-28T10:00:00').toISOString();
    await show(fullBrew());

    const head = root().querySelector('app-detail-head');
    expect(
      head.querySelector('h2').textContent.replace(/\s+/g, ' ').trim(),
    ).toBe('Kiambu AA');
    const lines = [...head.querySelectorAll('p.lines')].map((line) =>
      line.textContent.replace(/\s+/g, ' ').trim(),
    );
    expect(lines[0]).toContain('The Barn');
    expect(lines[0]).toContain('BREW_DETAIL_BEAN_AGE');
    // The day in the format of the settings.
    expect(lines[1]).toContain('14.12.2026');
    expect(head.querySelector('app-card-rating')).not.toBeNull();
    expect(head.querySelector('.heart').getAttribute('aria-pressed')).toBe(
      'false',
    );
    // The name is a heading only; the bean opens from its row.
    expect(head.querySelector('button.link, .arrow')).toBeNull();
  });

  it('heads an imported brew without a time with its roaster alone', async () => {
    const brew = fullBrew();
    delete brew.config.unix_timestamp;
    await show(brew);

    const lines = [...root().querySelectorAll('app-detail-head p.lines')];
    expect(lines.map((line) => line.textContent.trim())).toEqual(['The Barn']);
  });

  it('lists a single bean as a row of its own that opens the bean', async () => {
    await show(fullBrew());

    expect(headings()[0]).toBe('BREW_DETAIL_GROUP_BEANS');
    expect(labelsOf('beans')).toEqual(['BREW_DATA_BEAN_TYPE']);
    button('Kiambu AA').click();
    expect(
      (
        TestBed.inject(UIBeanHelper) as jasmine.SpyObj<UIBeanHelper>
      ).detailBean.calls.allArgs(),
    ).toContain([bean]);
  });

  it('lists no bean of a brew without one', async () => {
    const brew = fullBrew();
    brew.bean = '';
    // A brew without a bean reads an empty one.
    bean = new Bean();
    await show(brew);

    expect(headings()).not.toContain('BREW_DETAIL_GROUP_BEANS');
  });

  it('opens grinder, method and extraction yield from their values', async () => {
    modal.create.and.resolveTo({
      present: () => Promise.resolve(),
      onWillDismiss: () => Promise.resolve({}),
    } as never);
    await show(fullBrew());

    button('Comandante').click();
    button('V60').click();
    const yieldButton = root().querySelector<HTMLButtonElement>(
      '[data-key="calculated_extraction_yield"] button',
    );
    yieldButton.click();
    await fixture.whenStable();

    expect(
      (
        TestBed.inject(UIMillHelper) as jasmine.SpyObj<UIMillHelper>
      ).detailMill.calls.allArgs(),
    ).toContain([mill]);
    expect(
      (
        TestBed.inject(
          UIPreparationHelper,
        ) as jasmine.SpyObj<UIPreparationHelper>
      ).detailPreparation.calls.allArgs(),
    ).toContain([preparation]);
    expect(modal.create.calls.count()).toBeGreaterThan(0);
  });

  it('opens the cupping of a cupped brew to read and shows its aromas', async () => {
    const brew = fullBrew();
    brew.cupping.body = 7;
    brew.cupping.notes = 'Juicy';
    brew.cupped_flavor.custom_flavors = ['Hibiscus'];
    await show(brew);

    expect(labelsOf('result')).toEqual(
      jasmine.arrayContaining([
        'BREW_DETAIL_FLAVORS',
        'BREW_HEADER_CUPPING',
        'BREW_DETAIL_CUPPING_NOTE',
      ]),
    );
    modal.create.and.resolveTo({
      present: () => Promise.resolve(),
      onWillDismiss: () => Promise.resolve({}),
    } as never);
    root()
      .querySelector<HTMLButtonElement>('[data-key="cupping"] button')
      .click();
    await fixture.whenStable();
    expect(modal.create.calls.mostRecent().args[0].component).toBe(
      CuppingViewSheetComponent,
    );
    expect(uiBrewHelper.cupBrew.calls.count()).toBe(0);
  });

  it('edits the cupping from the sheet that shows it', async () => {
    const brew = fullBrew();
    brew.cupping.body = 7;
    await show(brew);
    modal.create.and.resolveTo({
      present: () => Promise.resolve(),
      onWillDismiss: () => Promise.resolve({ role: 'edit' }),
    } as never);
    root()
      .querySelector<HTMLButtonElement>('[data-key="cupping"] button')
      .click();
    await fixture.whenStable();
    expect(uiBrewHelper.cupBrew.calls.count()).toBe(1);
  });

  it('leads a brew without cupping to cupping it', async () => {
    await show(fullBrew());
    button('POPOVER_BREWS_OPTION_CUPPING').click();
    await fixture.whenStable();
    expect(uiBrewHelper.cupBrew.calls.count()).toBe(1);
  });

  it('lists several beans in a group, each opening its bean', async () => {
    const brew = fullBrew();
    brew.bean_parts = [
      { bean: 'bean', grind_weight: 7 },
      { bean: 'guji', grind_weight: 8 },
    ] as Brew['bean_parts'];
    const guji = new Bean();
    guji.config.uuid = 'guji';
    guji.name = 'Guji';
    spyOn(Brew.prototype, 'getBeans').and.returnValue([bean, guji]);
    spyOn(Brew.prototype, 'storedBean').and.callFake((uuid: string) =>
      uuid === 'guji' ? guji : bean,
    );
    await show(brew);

    expect(headings()[0]).toBe('BREW_DETAIL_GROUP_BEANS');
    expect(labelsOf('beans').length).toBe(2);
    root()
      .querySelector<HTMLButtonElement>('[data-key="bean-1"] button')
      .click();
    expect(
      (
        TestBed.inject(UIBeanHelper) as jasmine.SpyObj<UIBeanHelper>
      ).detailBean.calls.allArgs(),
    ).toContain([guji]);
    // The head names the beans and opens none of them.
    expect(root().querySelector('app-detail-head h2 button')).toBeNull();
  });

  it('shows the machine of a Sanremo brew after the recipe, with the place it ran from', async () => {
    const brew = fullBrew();
    brew.preparationDeviceBrew.type = PreparationDeviceType.SANREMO_YOU;
    brew.preparationDeviceBrew.params = Object.assign(new SanremoYOUParams(), {
      selectedMode: SanremoYOUMode.SLOT_CONTROLLING,
      slot: 12,
    });
    brew.flow_profile = 'brews/brew_flow_profile.json';
    await show(brew);

    expect(headings().slice(1, 4)).toEqual([
      'BREW_DETAIL_GROUP_RECIPE',
      'PREPARATION_DEVICE.TYPE_SANREMO_YOU.TITLE',
      'BREW_DETAIL_GROUP_GRAPH',
    ]);
    expect(labelsOf('machine')).toEqual(['SANREMO_BREW.MODE']);
  });

  it('leaves out the machine of an older Sanremo brew that stored no mode', async () => {
    const brew = fullBrew();
    brew.preparationDeviceBrew.type = PreparationDeviceType.SANREMO_YOU;
    brew.preparationDeviceBrew.params = new SanremoYOUParams();
    (
      brew.preparationDeviceBrew.params as { selectedMode: unknown }
    ).selectedMode = undefined;
    await show(brew);

    expect(headings()).not.toContain(
      'PREPARATION_DEVICE.TYPE_SANREMO_YOU.TITLE',
    );
  });

  it('shows the graph with its flows as the button that enlarges it', async () => {
    const brew = fullBrew();
    brew.flow_profile = 'brews/brew_flow_profile.json';
    await show(brew);

    const graph = button('.graph');
    expect(graph.querySelector('app-brew-graph-view')).not.toBeNull();
    expect(graph.getAttribute('aria-label')).toBe('GRAPH_ENLARGE');
    expect(labelsOf('graph')).toEqual([
      'BREW_DETAIL_FLOW_AVERAGE',
      'BREW_DETAIL_FLOW_PEAK',
    ]);
    graph.click();
    expect(
      (
        TestBed.inject(UIGraphHelper) as jasmine.SpyObj<UIGraphHelper>
      ).detailBrewGraph.calls.count(),
    ).toBeGreaterThan(0);
  });

  it('copies the note from its group', async () => {
    await show(fullBrew());

    expect(root().querySelector('.note').textContent).toBe('Saftig\nund klar');
    button('.copy').click();
    expect(
      (
        TestBed.inject(UIHelper) as jasmine.SpyObj<UIHelper>
      ).copyToClipboard.calls.allArgs(),
    ).toContain(['Saftig\nund klar']);
  });

  it('shows an old brew with grams stored as gr, an unrated brew as such, and leaves out empty values', async () => {
    const brew = new Brew();
    brew.config.uuid = 'old';
    brew.method_of_preparation = 'pour-over';
    brew.brew_quantity = 200;
    brew.brew_quantity_type = 'gr' as BREW_QUANTITY_TYPES_ENUM;
    (brew as { coffee_type: unknown }).coffee_type = null;
    await show(brew);

    const text = root().textContent;
    expect(text).toContain('200 g');
    expect(text).not.toContain('(gr)');
    expect(labelsOf('result')).toEqual([
      'BREW_DATA_RATING',
      'BREW_HEADER_CUPPING',
    ]);
    expect(text).toContain('VALUE_NOT_RATED');
    expect(labelsOf('recipe')).toEqual(['BREW_DATA_BREW_QUANTITY']);
  });

  it('repeats and edits the shown brew while the details still open', async () => {
    fixture = TestBed.createComponent(BrewDetailComponent);
    const brew = fullBrew();
    fixture.componentRef.setInput('brew', brew);

    await fixture.componentInstance.repeat();
    await fixture.componentInstance.edit();

    const [repeated, role] = menu.run.calls.mostRecent().args;
    expect(repeated.config.uuid).toBe('brew');
    expect(role).toBe(BREW_ACTION.REPEAT);
    expect(uiBrewHelper.editBrew.calls.mostRecent().args[0].config.uuid).toBe(
      'brew',
    );
  });

  it('offers the sheet of the details and carries out the graph actions there', async () => {
    const brew = fullBrew();
    brew.flow_profile = 'brews/brew_flow_profile.json';
    await show(brew);
    const cut = spyOn(component, 'cutFlowProfile').and.resolveTo();
    const excel = spyOn(component, 'downloadFlowProfile').and.resolveTo();
    const pickExport = spyOn(ActionSheetComponent, 'pick').and.resolveTo(
      'xlsx',
    );
    const more = button('.more');

    for (const role of [
      BREW_ACTION.CUT_GRAPH,
      BREW_ACTION.EXPORT_GRAPH,
      BREW_ACTION.DELETE,
    ]) {
      menu.pick.and.resolveTo(role);
      more.click();
      await fixture.whenStable();
    }

    expect(menu.pick.calls.allArgs()).toContain([
      component.data(),
      { inDetail: true },
    ]);
    expect(cut).toHaveBeenCalledTimes(1);
    expect(pickExport).toHaveBeenCalledTimes(1);
    expect(excel).toHaveBeenCalledTimes(1);
    expect(menu.run.calls.allArgs()).toContain([
      component.data(),
      BREW_ACTION.DELETE,
    ]);
  });

  it('toggles the heart and follows the stored brew', async () => {
    const brew = fullBrew();
    rows.set([{ uuid: 'brew', raw: JSON.parse(JSON.stringify(brew)) }]);
    await show(brew);

    root().querySelector<HTMLButtonElement>('app-detail-head .heart').click();
    expect(menu.run.calls.allArgs()).toContain([
      jasmine.anything(),
      BREW_ACTION.TOGGLE_FAVOURITE,
    ]);
    rows.set([
      {
        uuid: 'brew',
        raw: { ...JSON.parse(JSON.stringify(brew)), favourite: true },
      },
    ]);
    await fixture.whenStable();
    expect(
      root()
        .querySelector('app-detail-head .heart')
        .getAttribute('aria-pressed'),
    ).toBe('true');
  });

  describe('of another app', () => {
    const XBLOOM = {
      source: 'xbloom',
      sourceName: 'xBloom',
      device: 'xBloom Studio',
      sourceUrl: 'https://example.com/brews/42',
      schema: 1,
    };

    beforeEach(() => {
      TestBed.inject(TranslateService).setTranslation('de', de);
      TestBed.inject(TranslateService).use('de');
    });

    async function showFrom(imported: unknown, brew = fullBrew()) {
      brew.customInformation = {
        imported,
      } as unknown as Brew['customInformation'];
      await show(brew);
    }

    function row(): HTMLElement | null {
      return root().querySelector('app-brew-source-row');
    }

    /** The lines of the row, as they are shown. */
    function lines(): string[] {
      return [...row().querySelectorAll('.line')].map((line) =>
        line.textContent.trim(),
      );
    }

    it('ends the equipment with the app, its device and where a tap leads', async () => {
      await showFrom(XBLOOM);

      const group = row().closest('app-detail-group');
      expect(group.getAttribute('data-group')).toBe('equipment');
      expect(group.querySelector('.bq-section-body').lastElementChild).toBe(
        row(),
      );
      expect(lines()).toEqual([
        'Von xBloom',
        'xBloom Studio',
        'öffnet example.com',
      ]);

      const key = row().querySelector('button');
      expect(key.getAttribute('aria-label')).toBe(
        'Von xBloom, xBloom Studio, öffnet example.com im Browser',
      );
      const helper = TestBed.inject(UIHelper) as jasmine.SpyObj<UIHelper>;
      expect(helper.openExternalWebpage.calls.count()).toBe(0);
      key.click();
      expect(helper.openExternalWebpage.calls.allArgs()).toEqual([
        ['https://example.com/brews/42'],
      ]);
    });

    it('is no key without a safe address, and says nothing of opening', async () => {
      for (const sourceUrl of [
        undefined,
        'http://example.com/42',
        'javascript:alert(1)',
        42,
      ]) {
        await showFrom({ ...XBLOOM, sourceUrl });

        expect(row().querySelector('button, a')).toBeNull();
        expect(lines()).toEqual(['Von xBloom', 'xBloom Studio']);
      }
    });

    it('says that the brew was added where the app sent no device', async () => {
      await showFrom({ ...XBLOOM, device: undefined });

      expect(lines()).toEqual([
        'Von xBloom',
        'Übernommen',
        'öffnet example.com',
      ]);
      expect(row().querySelector('button').getAttribute('aria-label')).toBe(
        'Von xBloom, übernommen, öffnet example.com im Browser',
      );
    });

    it('shortens both names to 80 characters, at a word', async () => {
      await showFrom({
        ...XBLOOM,
        sourceName: 'Brew '.repeat(100),
        device: 'x'.repeat(512),
        sourceUrl: undefined,
      });

      const [app, device] = lines();
      expect(app).toBe(`Von ${'Brew '.repeat(16).trim()}…`);
      expect(device).toBe(`${'x'.repeat(79)}…`);
    });

    it('shows it although no other equipment is shown', async () => {
      storedSettings.set(settingsWithAll(false));
      await showFrom(XBLOOM);

      expect(headings()).toContain(de.BREW_DETAIL_GROUP_EQUIPMENT);
      expect(lines()[0]).toBe('Von xBloom');
    });

    it('shows nothing for what a backup holds instead of a source', async () => {
      for (const imported of ['xBloom', 42, null, undefined, [], {}]) {
        await showFrom(imported);
        expect(row()).toBeNull();
      }
      const brew = fullBrew();
      brew.customInformation = null;
      await show(brew);
      expect(row()).toBeNull();
      expect(headings().length).toBeGreaterThan(3);
    });
  });

  it('closes once the brew is deleted', async () => {
    const brew = fullBrew();
    rows.set([{ uuid: 'brew', raw: JSON.parse(JSON.stringify(brew)) }]);
    await show(brew);
    expect(modal.dismiss.calls.count()).toBe(0);

    rows.set([]);
    await fixture.whenStable();

    expect(modal.dismiss.calls.allArgs()).toEqual([
      [{ dismissed: true }, undefined, BrewDetailComponent.COMPONENT_ID],
    ]);
  });
});
