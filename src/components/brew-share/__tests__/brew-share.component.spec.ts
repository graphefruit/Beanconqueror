import { NO_ERRORS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';
import { defineCustomElement as defineButton } from '@ionic/core/components/ion-button.js';

import {
  provideTranslateService,
  TranslatePipe,
  TranslateService,
} from '@ngx-translate/core';

import { contrast, firstColour, Rgb } from '../../../../e2e/support/colour';
import { Bean } from '../../../classes/bean/bean';
import { Brew, BrewInstanceHelper } from '../../../classes/brew/brew';
import { Mill } from '../../../classes/mill/mill';
import { Preparation } from '../../../classes/preparation/preparation';
import { Settings } from '../../../classes/settings/settings';
import { PREPARATION_TYPES } from '../../../enums/preparations/preparationTypes';
import { GraphHelperService } from '../../../services/graphHelper/graph-helper.service';
import { ShareService } from '../../../services/shareService/share-service.service';
import { ThemeService } from '../../../services/theme/theme.service';
import { UIAlert } from '../../../services/uiAlert';
import { UIBeanStorage } from '../../../services/uiBeanStorage';
import { UILog } from '../../../services/uiLog';
import { UIMillStorage } from '../../../services/uiMillStorage';
import { UIPreparationStorage } from '../../../services/uiPreparationStorage';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { BrewSourceComponent } from '../../brews/brew-source/brew-source.component';
import { ShareSheetComponent } from '../../share-sheet/share-sheet.component';
import { ShareStarsComponent } from '../../share-sheet/share-stars.component';
import { BrewShareComponent } from '../brew-share.component';
import { GRAPH_INK } from '../share-palettes';

const IMAGE = 'data:image/png;base64,AAAA';
const GRAPH = {
  image: IMAGE,
  curves: [
    { name: 'Weight', colour: '#336699' },
    { name: 'Pressure', colour: '#993366' },
  ],
};

type Spies<K extends string> = Record<K, jasmine.Spy>;

describe('BrewShareComponent', () => {
  let fixture: ComponentFixture<BrewShareComponent>;
  let settings: Settings;
  let graphHelper: Spies<'brewGraphImage'>;
  let shareService: Spies<'shareElementAsImage'>;
  let uiAlert: Spies<'showMessage'>;
  let uiLog: Spies<'error'>;
  let modalController: Spies<'create' | 'dismiss'>;
  let theme: Spies<'isDarkMode'>;

  beforeEach(() => {
    settings = new Settings();
    settings.date_format = 'DD.MM.YYYY';
    graphHelper = jasmine.createSpyObj('GraphHelperService', [
      'brewGraphImage',
    ]);
    graphHelper.brewGraphImage.and.resolveTo(undefined);
    shareService = jasmine.createSpyObj('ShareService', [
      'shareElementAsImage',
    ]);
    shareService.shareElementAsImage.and.resolveTo('shared');
    uiAlert = jasmine.createSpyObj('UIAlert', ['showMessage']);
    uiLog = jasmine.createSpyObj('UILog', ['error']);
    modalController = jasmine.createSpyObj('ModalController', [
      'create',
      'dismiss',
    ]);
    theme = jasmine.createSpyObj('ThemeService', { isDarkMode: false });

    TestBed.overrideComponent(BrewShareComponent, {
      set: {
        imports: [
          TranslatePipe,
          BrewSourceComponent,
          ShareSheetComponent,
          ShareStarsComponent,
        ],
        schemas: [NO_ERRORS_SCHEMA],
      },
    });
    TestBed.overrideComponent(ShareSheetComponent, {
      set: { imports: [TranslatePipe], schemas: [NO_ERRORS_SCHEMA] },
    });
    TestBed.configureTestingModule({
      imports: [BrewShareComponent],
      providers: [
        provideTranslateService(),
        { provide: SettingsStore, useValue: { settings: () => settings } },
        { provide: GraphHelperService, useValue: graphHelper },
        { provide: ShareService, useValue: shareService },
        { provide: UIAlert, useValue: uiAlert },
        { provide: UILog, useValue: uiLog },
        { provide: ModalController, useValue: modalController },
        { provide: ThemeService, useValue: theme },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', {
      BREW_DATA_NOTES: 'Notes',
      BREW_DATA_MILL: 'Grinder',
      A11Y: { HAS_GRAPH_CURVES: 'With graph: {{curves}}' },
      SHARE_CARD: {
        DESCRIPTION: 'Image of the brew: {{content}}',
        CARAMEL: 'Caramel',
        APP_LIGHT: 'App light',
        APP_DARK: 'App dark',
        GRAPH_FAILED: 'The graph could not be added to the image.',
      },
    });
    translate.use('en');
    BrewInstanceHelper.setEntryAmountBackToZero();
  });

  afterEach(() => {
    (UIBeanStorage as any).instance = undefined;
    (UIPreparationStorage as any).instance = undefined;
    (UIMillStorage as any).instance = undefined;
  });

  function makeBrew(): Brew {
    const bean = new Bean();
    bean.config.uuid = 'bean-1';
    bean.name = 'Yirgacheffe';
    bean.roaster = 'Tonino';
    bean.cost = 17.9;
    const preparation = new Preparation();
    preparation.config.uuid = 'preparation-1';
    preparation.name = 'V60';
    preparation.type = PREPARATION_TYPES.V60;
    const mill = new Mill();
    mill.config.uuid = 'mill-1';
    mill.name = 'Comandante';
    (UIBeanStorage as any).instance = { getByUUID: () => bean };
    (UIPreparationStorage as any).instance = { getByUUID: () => preparation };
    (UIMillStorage as any).instance = { getByUUID: () => mill };

    const brew = new Brew();
    brew.config.unix_timestamp = new Date(2027, 0, 15, 9, 20).getTime() / 1000;
    brew.bean = bean.config.uuid;
    brew.method_of_preparation = preparation.config.uuid;
    brew.mill = mill.config.uuid;
    brew.grind_weight = 18;
    brew.brew_quantity = 300;
    return brew;
  }

  async function show(brew = makeBrew()): Promise<HTMLElement> {
    fixture = TestBed.createComponent(BrewShareComponent);
    fixture.componentRef.setInput('brew', brew);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  afterEach(() => fixture?.destroy());

  const picture = (host: HTMLElement) =>
    host.querySelector<HTMLElement>('.share-frame[role="img"]');
  const swatches = (host: HTMLElement) =>
    host.querySelectorAll<HTMLButtonElement>('[role="radio"]');
  const sheet = () =>
    fixture.debugElement.query(
      (node) => node.componentInstance instanceof ShareSheetComponent,
    ).componentInstance as ShareSheetComponent;
  const ready = () => (sheet() as unknown as { ready: () => boolean }).ready();

  /** Lets the plot be measured and the graph come in. */
  async function settle(): Promise<void> {
    for (let i = 0; i < 3; i++) {
      await new Promise((resolve) =>
        requestAnimationFrame(() => setTimeout(resolve)),
      );
      await fixture.whenStable();
      fixture.detectChanges();
    }
  }

  async function showGraph(brew = makeBrew()): Promise<HTMLElement> {
    brew.flow_profile = 'brews/1_flow_profile.json';
    const host = await show(brew);
    await settle();
    return host;
  }

  it('shows the brew card as a picture named after its content', async () => {
    const host = await show();

    expect(picture(host).textContent).toContain('15.01.2027');
    expect(picture(host).textContent).toContain('Yirgacheffe');
    expect(picture(host).textContent).toContain('Comandante');
    expect(picture(host).textContent).toContain('BeanConqueror');
    expect(picture(host).textContent).not.toContain('17.9');
    expect(picture(host).getAttribute('aria-label')).toMatch(
      /^Image of the brew: 15\.01\.2027 09:20\. Yirgacheffe \(Tonino\)\..*Grinder: Comandante\..*BeanConqueror$/,
    );
    // The icon as it is, not a silhouette: some are photos of the device.
    const icon =
      picture(host).querySelector<HTMLImageElement>('.share-tile img');
    expect(icon.getAttribute('src')).toBe(
      'assets/custom-ion-icons/beanconqueror-preparation-v60.svg',
    );
    expect(icon.getAttribute('alt')).toBe('');
    const look = getComputedStyle(icon);
    expect([look.filter, look.maskImage, look.mixBlendMode]).toEqual([
      'none',
      'none',
      'normal',
    ]);
  });

  it('puts the method on a sand tile, the rating beside a short name and below a long one, a line above the values', async () => {
    const brew = makeBrew();
    brew.rating = 4.5;
    brew.getBean().name = 'Kiambu';
    let host = await show(brew);
    await settle();
    const head = () => picture(host).querySelector('.share-head');

    expect(head().classList).not.toContain('share-head-below');
    expect(head().querySelectorAll('.share-rating [data-star]').length).toBe(5);
    expect(
      getComputedStyle(picture(host).querySelector('.share-tile'))
        .backgroundColor,
    ).toBe('rgb(243, 233, 220)');
    expect(getComputedStyle(head()).borderBottomStyle).toBe('none');
    expect(
      getComputedStyle(picture(host).querySelector('.share-rows'))
        .borderTopStyle,
    ).toBe('solid');

    brew.getBean().name = 'Ethiopia Gesha Village Lot 74 Washed Anaerobic';
    host = await show(brew);
    await settle();
    expect(head().classList).toContain('share-head-below');
    const name = picture(host).querySelector('.share-bean');
    const rating = picture(host).querySelector('.share-rating');
    expect(rating.getBoundingClientRect().top).toBeGreaterThan(
      name.getBoundingClientRect().bottom - 1,
    );
    expect(rating.getBoundingClientRect().left).toBeCloseTo(
      name.getBoundingClientRect().left,
      0,
    );
  });

  it('starts in the colours of the app, light or dark as it is, and changes with the choice', async () => {
    let host = await show();
    const radios = swatches(host);
    expect(radios.length).toBe(4);
    expect(radios[1].getAttribute('aria-checked')).toBe('true');
    expect(getComputedStyle(picture(host)).backgroundColor).toBe(
      'rgb(234, 217, 196)',
    );

    radios[0].click();
    fixture.detectChanges();
    expect(picture(host).style.getPropertyValue('--share-frame')).toBe(
      '#825634',
    );

    theme.isDarkMode.and.returnValue(true);
    host = await show();
    expect(swatches(host)[2].getAttribute('aria-checked')).toBe('true');
  });

  it("draws the app's light and dark colours whatever mode the app shows, every text at 4.5:1", async () => {
    // As the brew card in either mode: page, card, text, secondary text.
    const APP: Record<string, Rgb[]> = {
      light: [
        [234, 217, 196],
        [255, 255, 255],
        [33, 25, 20],
        [74, 56, 44],
      ],
      dark: [
        [22, 17, 14],
        [42, 33, 26],
        [255, 255, 255],
        [225, 209, 191],
      ],
    };
    const brew = makeBrew();
    brew.rating = 4;
    for (const appIsDark of [false, true]) {
      theme.isDarkMode.and.returnValue(appIsDark);
      const host = await show(brew);
      const radios = swatches(host);
      for (const [index, id] of [
        'caramel',
        'light',
        'dark',
        'sage',
      ].entries()) {
        radios[index].click();
        fixture.detectChanges();
        const colour = (selector: string, property = 'color') =>
          firstColour(
            getComputedStyle(
              picture(host).querySelector(selector) ?? picture(host),
            ).getPropertyValue(property),
          );
        const frame = colour(':scope', 'background-color');
        const card = colour('.share-card', 'background-color');
        const text = colour(':scope');
        const muted = colour('.share-roaster');
        const context = `${id} in an app that is ${appIsDark ? 'dark' : 'light'}`;
        for (const [name, ink] of Object.entries({
          text,
          muted,
          accent: colour('.share-bean'),
          stars: colour('.share-rating'),
        })) {
          expect(contrast(ink, card))
            .withContext(`${name}, ${context}`)
            .toBeGreaterThanOrEqual(4.5);
        }
        expect(contrast(colour('.share-brand'), frame))
          .withContext(`stamp, ${context}`)
          .toBeGreaterThanOrEqual(4.5);
        if (APP[id]) {
          expect([frame, card, text, muted])
            .withContext(context)
            .toEqual(APP[id]);
          const ink = Number.parseInt(
            GRAPH_INK[id === 'dark' ? 'dark' : 'light'].slice(1),
            16,
          );
          expect([(ink >> 16) & 255, (ink >> 8) & 255, ink & 255])
            .withContext('graph axes as the secondary text')
            .toEqual(muted);
        }
        const swatch = host.querySelectorAll('.share-swatch')[index];
        expect(firstColour(getComputedStyle(swatch).backgroundColor))
          .withContext(`swatch, ${context}`)
          .toEqual(frame);
      }
    }
  });

  it('offers the note only when there is one and shows it as the brew card does', async () => {
    expect((await show()).querySelector('ion-toggle')).toBeNull();

    const brew = makeBrew();
    brew.note = 'Sweet and clean';
    let host = await show(brew);
    expect(host.querySelector('ion-toggle')).not.toBeNull();
    expect(picture(host).textContent).not.toContain('Sweet and clean');

    settings.visible_list_view_parameters.note = true;
    host = await show(brew);
    expect(picture(host).textContent).toContain('Sweet and clean');
    expect(picture(host).getAttribute('aria-label')).toContain(
      'Notes: Sweet and clean',
    );

    host
      .querySelector('ion-toggle')
      .dispatchEvent(
        new CustomEvent('ionChange', { detail: { checked: false } }),
      );
    fixture.detectChanges();
    expect(picture(host).textContent).not.toContain('Sweet and clean');
    expect(picture(host).getAttribute('aria-label')).not.toContain('Notes');
  });

  it('shows the age of the bean on the day of the brew, none below zero', async () => {
    settings.visible_list_view_parameters.bean_age_by_brew_date = true;
    const brew = makeBrew();
    const roastedOn = (day: number) => {
      brew.getBean().roastingDate = new Date(2027, 0, day).toISOString();
    };
    const label = 'BREW_INFORMATION_BEAN_AGE';

    roastedOn(5);
    expect(picture(await show(brew)).textContent).toContain(label);
    fixture.destroy();

    roastedOn(20);
    expect(picture(await show(brew)).textContent).not.toContain(label);
  });

  it('is 4:5 without a graph, its labels as the app writes them', async () => {
    const host = await show();
    const frame = picture(host).getBoundingClientRect();

    expect(frame.height / frame.width).toBeCloseTo(1.25, 1);
    expect(
      getComputedStyle(host.querySelector('.share-label')).textTransform,
    ).toBe('none');
    expect(graphHelper.brewGraphImage).not.toHaveBeenCalled();
  });

  it('puts the graph in 9:16, drawn to fit its plot, the curves named beside it', async () => {
    graphHelper.brewGraphImage.and.resolveTo(GRAPH);
    const brew = makeBrew();

    const host = await showGraph(brew);

    const frame = picture(host).getBoundingClientRect();
    expect(frame.height / frame.width).toBeCloseTo(16 / 9, 1);
    const plot = host.querySelector('.share-plot').getBoundingClientRect();
    const [, width, height, look] =
      graphHelper.brewGraphImage.calls.mostRecent().args;
    expect(width).toBe(220);
    expect(height / width).toBeCloseTo(plot.height / plot.width, 1);
    expect(look).toEqual({ dark: false, ink: '#4a382c', ground: '#fbfaf6' });
    const image = picture(host).querySelector('.share-plot img');
    expect(image.getAttribute('src')).toBe(IMAGE);
    expect(image.getAttribute('alt')).toBe('');
    expect(
      [...host.querySelectorAll('.share-curves li')].map((li) =>
        li.textContent.trim(),
      ),
    ).toEqual(['Weight', 'Pressure']);
    expect(picture(host).getAttribute('aria-label')).toContain(
      'With graph: Weight, Pressure',
    );
    expect(ready()).toBeTrue();
  });

  it('gives the height a long card needs to the picture, never takes it from the graph', async () => {
    graphHelper.brewGraphImage.and.resolveTo(GRAPH);
    // The graph of a usual brew in 9:16, in widths of the picture.
    const standard = 0.628;
    let host = await showGraph();
    const usual = () =>
      host.querySelector('.share-graph').getBoundingClientRect().height /
      picture(host).getBoundingClientRect().width;
    expect(usual()).toBeGreaterThan(standard);

    const brew = makeBrew();
    brew.note = 'A long note about the brew. '.repeat(30);
    settings.visible_list_view_parameters.note = true;
    host = await showGraph(brew);

    expect(usual()).toBeGreaterThanOrEqual(standard - 0.01);
    const frame = picture(host).getBoundingClientRect();
    expect(frame.height / frame.width).toBeGreaterThan(16 / 9 + 0.05);
  });

  it('leaves the graph out with its switch, back to 4:5', async () => {
    graphHelper.brewGraphImage.and.resolveTo(GRAPH);
    const host = await showGraph();

    const toggle = host.querySelector('ion-toggle');
    expect(toggle.textContent).toContain('SHARE_CARD.SHOW_GRAPH');
    toggle.dispatchEvent(
      new CustomEvent('ionChange', { detail: { checked: false } }),
    );
    fixture.detectChanges();

    expect(picture(host).querySelector('.share-graph')).toBeNull();
    const frame = picture(host).getBoundingClientRect();
    expect(frame.height / frame.width).toBeCloseTo(1.25, 1);
    expect(picture(host).getAttribute('aria-label')).not.toContain('graph');
  });

  it('draws the graph again only when a colour needs the other mode, sharing nothing meanwhile', async () => {
    const DARK = { ...GRAPH, image: 'data:image/png;base64,DARK' };
    const pending: ((image: typeof GRAPH) => void)[] = [];
    graphHelper.brewGraphImage.and.callFake(
      () => new Promise((resolve) => pending.push(resolve)),
    );
    const host = await showGraph();
    expect(ready()).toBeFalse();
    pending.shift()(GRAPH);
    await settle();
    expect(ready()).toBeTrue();
    const drawn = graphHelper.brewGraphImage.calls.count();

    swatches(host)[0].click(); // caramel: light as well
    await settle();
    expect(graphHelper.brewGraphImage.calls.count()).toBe(drawn);

    swatches(host)[2].click(); // espresso: dark
    await settle();
    expect(graphHelper.brewGraphImage.calls.mostRecent().args[3]).toEqual({
      dark: true,
      ink: '#e1d1bf',
      ground: '#2a211a',
    });
    expect(ready()).toBeFalse();

    // Back to light before the dark graph is in: the late dark one is dropped.
    swatches(host)[0].click();
    await settle();
    pending.shift()(DARK);
    await settle();
    expect(ready()).toBeFalse();
    pending.shift()(GRAPH);
    await settle();
    expect(ready()).toBeTrue();
    expect(
      picture(host).querySelector('.share-plot img').getAttribute('src'),
    ).toBe(IMAGE);
  });

  it('shows the marks of the brew card and names them, the import without its device', async () => {
    const brew = makeBrew();
    brew.best_brew = true;
    brew.favourite = true;
    brew.customInformation.imported = {
      source: 'gaggiuino',
      sourceName: 'Gaggiuino',
      device: 'GAGGIUINO-3F2A',
      schema: 1,
    };
    brew.getBean().frozenDate = '2027-01-01';
    TestBed.inject(TranslateService).setTranslation(
      'en',
      {
        POPOVER_BEST_BREW: 'Best brew',
        POPOVER_BREWS_OPTION_TOGGLE_FAVOURITE: 'Favourite',
        FROZEN_BEANS: 'Frozen',
        TAKEOVER: {
          SOURCE: 'From {{app}}',
          SHARE_IMAGE_SOURCE_SCREEN_READER: 'Added from the app {{appName}}',
        },
      },
      true,
    );

    const host = await show(brew);

    expect(picture(host).querySelectorAll('svg.share-mark').length).toBe(3);
    expect(picture(host).textContent).toContain('From Gaggiuino');
    // Drawn inline, as an icon would not come out in the picture.
    expect(picture(host).querySelector('app-brew-source svg')).not.toBeNull();
    expect(picture(host).textContent).not.toContain('3F2A');
    expect(picture(host).getAttribute('aria-label')).toMatch(
      /^Image of the brew: Best brew\. Favourite\. 15\.01\.2027 09:20\. Frozen\. Yirgacheffe \(Tonino\)\. Added from the app Gaggiuino\./,
    );
  });

  it('draws a thawed bean with its own sign, not a snowflake in brackets', async () => {
    const markOf = (host: HTMLElement) =>
      picture(host).querySelector('.share-bean svg.share-mark path').outerHTML;
    const brew = makeBrew();
    brew.getBean().frozenDate = '2027-01-01';
    const frozen = markOf(await show(brew));
    fixture.destroy();
    brew.getBean().unfrozenDate = '2027-01-03';

    const host = await show(brew);

    expect(markOf(host)).not.toBe(frozen);
    expect(
      picture(host).querySelector('.share-bean').textContent,
    ).not.toContain('(');
  });

  it('tells and logs when the graph cannot be drawn and keeps the card', async () => {
    const error = new Error('no file');
    graphHelper.brewGraphImage.and.rejectWith(error);

    const host = await showGraph();

    expect(uiLog.error).toHaveBeenCalledWith(
      'Share - could not draw the graph',
      error,
    );
    expect(host.querySelector('[role="status"]').textContent).toContain(
      'The graph could not be added to the image.',
    );
    expect(picture(host).querySelector('.share-graph')).toBeNull();
    expect(host.querySelector('ion-toggle')).toBeNull();
    expect(ready()).toBeTrue();
  });

  it('opens as a sheet for the brew, a wide dialog on a tablet', async () => {
    const modal = jasmine.createSpyObj('HTMLIonModalElement', [
      'present',
      'onWillDismiss',
      'querySelector',
    ]);
    modal.onWillDismiss.and.resolveTo({});
    modalController.create.and.resolveTo(modal);
    const brew = makeBrew();

    await BrewShareComponent.open(
      modalController as unknown as ModalController,
      brew,
      true,
    );

    expect(modalController.create).toHaveBeenCalledOnceWith(
      jasmine.objectContaining({
        component: BrewShareComponent,
        componentProps: { brew, tablet: true },
        cssClass: ['bq-sheet', 'bq-sheet--tall', 'bq-sheet--wide'],
      }),
    );
    expect(modal.present).toHaveBeenCalled();
  });
});
