import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { Brew } from 'src/classes/brew/brew';
import de from '../../../../assets/i18n/de.json';
import { BrewFlow } from '../../../../classes/brew/brewFlow';
import { GaggimateDevice } from '../../../../classes/preparationDevice/gaggimate/gaggimateDevice';
import { GaggiuinoDevice } from '../../../../classes/preparationDevice/gaggiuino/gaggiuinoDevice';
import { MeticulousDevice } from '../../../../classes/preparationDevice/meticulous/meticulousDevice';
import { Settings } from '../../../../classes/settings/settings';
import { CutMarkersPlugin } from '../../../../components/brews/graph/overlays/cut-markers';
import type { SeriesDef } from '../../../../components/brews/graph/series-def';
import { UplotRenderer } from '../../../../components/brews/graph/uplot-renderer';
import { PreparationDeviceType } from '../../../../enums/preparationDevice/preparationDeviceType';
import { PREPARATION_STYLE_TYPE } from '../../../../enums/preparations/preparationStyleTypes';
import { ThemeService } from '../../../../services/theme/theme.service';
import { UILog } from '../../../../services/uiLog';
import { UISettingsStorage } from '../../../../services/uiSettingsStorage';
import {
  applyFlowCut,
  FlowCutSave,
} from '../../../../stores/brews/flow-cut-rules';
import { BrewPopoverCutComponent } from '../brew-popover-cut.component';

const { ESPRESSO, POUR_OVER } = PREPARATION_STYLE_TYPE;

/** A Meticulous shot of 30 s whose times have to be recovered for the cut. */
function legacyShot(): BrewFlow {
  const flow = MeticulousDevice.returnBrewFlowForShotData(
    [100, 1350, 30125].map((time, index) => ({
      time,
      shot: { weight: index * 12, pressure: 9, gravimetric_flow: 2 },
    })),
  );
  for (const samples of [flow.weight, flow.pressureFlow, flow.realtimeFlow]) {
    samples.forEach((sample) => {
      sample.brew_time = '';
    });
  }
  return flow;
}

/** A shot with an imported metric next to the weight. */
function shotWithMetric(): BrewFlow {
  const flow = legacyShot();
  flow.customMetrics.counter = flow.weight.map((sample, i) => ({
    value: i * 5,
    timestamp: sample.timestamp,
    brew_time: sample.brew_time,
  }));
  flow.customAxes = [
    {
      key: 'counter',
      name: 'Counter',
      unit: 'ml',
      colorLight: '#123456',
      colorDark: '#abcdef',
    },
  ];
  return flow;
}

function brew(style_type = ESPRESSO, values: Partial<Brew> = {}): Brew {
  return {
    ...values,
    getPreparation: () => ({ style_type }),
  } as unknown as Brew;
}

/** A curve of `grams`, one second apart. */
function weights(...grams: number[]): BrewFlow['weight'] {
  return grams.map((actual_weight, second) => ({
    brew_time: second.toFixed(1),
    timestamp: `00:00:0${second}.000`,
    actual_weight,
    old_weight: 0,
    actual_smoothed_weight: actual_weight,
    old_smoothed_weight: 0,
    calculated_real_flow: 0,
    not_mutated_weight: actual_weight,
  }));
}

/** A shot as the app takes it over from each machine: `grams` in its cup, one second apart. */
const MACHINE_SHOTS: Record<string, (grams: number[]) => BrewFlow> = {
  Meticulous: (grams) =>
    MeticulousDevice.returnBrewFlowForShotData(
      grams.map((weight, second) => ({
        time: second * 1000,
        shot: { weight, pressure: 9, gravimetric_flow: 2 },
      })),
    ),
  GaggiMate: (grams) =>
    GaggimateDevice.returnBrewFlowForShotData(
      grams.map((v, second) => ({ t: second * 1000, v })),
      7,
    ),
  // Sends every value in tenths.
  Gaggiuino: (grams) => {
    const tenths = (of: (gram: number, second: number) => number) =>
      grams.map((gram, second) => of(gram, second) * 10);
    return GaggiuinoDevice.returnBrewFlowForShotData({
      datapoints: {
        timeInShot: tenths((_, second) => second),
        shotWeight: tenths((gram) => gram),
        pumpFlow: tenths(() => 2),
        pressure: tenths(() => 9),
        temperature: tenths(() => 93),
      },
    });
  },
};

/** The text of `part` as it is read, every gap one space. */
function textOf(part: Element): string {
  return part.textContent.replace(/\s+/g, ' ').trim();
}

function rangeInput(lower: number, upper: number): Event {
  return { detail: { value: { lower, upper } } } as unknown as Event;
}

describe('BrewPopoverCutComponent', () => {
  let fixture: ComponentFixture<BrewPopoverCutComponent>;
  let component: BrewPopoverCutComponent;
  let dark: ReturnType<typeof signal<boolean>>;
  let dismiss: jasmine.Spy;
  let logError: jasmine.Spy;

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function chart(): HTMLElement {
    return element().querySelector('.chart');
  }

  function drawn(): HTMLElement | null {
    return chart().querySelector('.uplot');
  }

  async function frame(): Promise<void> {
    fixture.detectChanges();
    await new Promise((resolve) => requestAnimationFrame(resolve));
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
  }

  /** Settles until `done` holds; the first load of uPlot may take a moment. */
  async function until(done: () => boolean): Promise<void> {
    for (let i = 0; i < 40 && !done(); i++) {
      await frame();
    }
  }

  function create(flow: BrewFlow, of = brew()): void {
    fixture = TestBed.createComponent(BrewPopoverCutComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('brew', of);
    fixture.componentRef.setInput('flowProfile', flow);
    element().style.display = 'block';
    element().style.width = '320px';
    document.body.appendChild(element());
    fixture.detectChanges();
  }

  beforeEach(() => {
    dark = signal(false);
    dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    logError = jasmine.createSpy('error');
    TestBed.configureTestingModule({
      imports: [BrewPopoverCutComponent],
      providers: [
        provideTranslateService(),
        { provide: ModalController, useValue: { dismiss } },
        { provide: ThemeService, useValue: { dark } },
        { provide: UILog, useValue: { error: logError } },
        {
          provide: UISettingsStorage,
          useValue: { getSettings: () => new Settings() },
        },
      ],
    });
  });

  afterEach(() => {
    element().remove();
    fixture.destroy();
  });

  it('offers the whole profile, previews the weight and saves the cut', () => {
    create(legacyShot(), brew(ESPRESSO, { brew_beverage_quantity: 24 }));

    expect(component.maxTime()).toBe(30.025);
    expect(component.cutRange()).toEqual({ lower: 0, upper: 30.025 });
    expect(component.newWeights()[0].grams).toBe(24);
    expect(component.saveDisabled()).toBeTrue();
    component.onRangeInput(rangeInput(1.25, 2));
    expect(component.newWeights()[0].grams).toBe(12);
    expect(component.duration()).toBe(0.75);
    expect(component.rightCut()).toBeCloseTo(28.025, 6);
    expect(component.saveDisabled()).toBeFalse();

    component.save();

    const [cut, role, id] = dismiss.calls.mostRecent().args;
    expect(role).toBe('save');
    expect(id).toBe(BrewPopoverCutComponent.COMPONENT_ID);
    const saved = cut as { flowProfile: BrewFlow } & Record<string, unknown>;
    expect(saved.flowProfile.weight.length).toBe(1);
    expect(saved.brew_beverage_quantity).toBe(12);
    expect(saved.brew_time).toBe(0);
    expect(saved.brew_time_milliseconds).toBe(750);
  });

  // The time is read as seconds plus milliseconds, as the timer stores it.
  for (const { lower, upper, seconds, milliseconds } of [
    { lower: 0, upper: 24.6, seconds: 24, milliseconds: 600 },
    { lower: 1.1, upper: 3.4, seconds: 2, milliseconds: 300 },
    { lower: 0, upper: 29.9999, seconds: 30, milliseconds: 0 },
  ]) {
    it(`stores the brew time of a cut from ${lower} s to ${upper} s once, the rest of a second as milliseconds`, () => {
      create(legacyShot());
      component.onRangeInput(rangeInput(lower, upper));

      component.save();

      const [saved] = dismiss.calls.mostRecent().args as [
        { brew_time: number; brew_time_milliseconds: number },
      ];
      expect([saved.brew_time, saved.brew_time_milliseconds]).toEqual([
        seconds,
        milliseconds,
      ]);
    });
  }

  it('shows the new weight and duration as text', async () => {
    create(legacyShot(), brew(ESPRESSO, { brew_beverage_quantity: 24 }));
    component.onRangeInput(rangeInput(1.25, 2));
    await until(() => component.loaded());
    await frame();

    const text = textOf(element());
    expect(text).toContain('12.0 g');
    expect(text).toContain('0.75s');
    expect(text).toContain('1.250s');
    expect(text).toContain('28.025s');
  });

  it('closes without a cut', () => {
    create(legacyShot());

    component.dismiss();

    expect(dismiss).toHaveBeenCalledOnceWith(
      undefined,
      'cancel',
      BrewPopoverCutComponent.COMPONENT_ID,
    );
  });

  it('draws the graph with its imported metrics as a named picture', async () => {
    const setSeries = spyOn(
      UplotRenderer.prototype,
      'setSeries',
    ).and.callThrough();
    create(shotWithMetric());
    await until(() => !!drawn()?.querySelector('canvas'));

    expect(drawn()).not.toBeNull();
    expect(chart().getAttribute('aria-label')).toBe(
      'A11Y.GRAPH_VALUES_AS_TEXT',
    );
    expect(element().querySelector('#cutChart')).toBeNull();
    const defs = setSeries.calls.mostRecent().args[0] as SeriesDef[];
    const metric = defs.find((def) => def.id === 'custom:counter');
    expect(metric?.colour).toEqual({ light: '#123456', dark: '#abcdef' });
  });

  it('puts the cut markers where the knobs are, without drawing the graph again', async () => {
    const mount = spyOn(UplotRenderer.prototype, 'mount').and.callThrough();
    const setViewport = spyOn(
      UplotRenderer.prototype,
      'setViewport',
    ).and.callThrough();
    const setSeries = spyOn(
      UplotRenderer.prototype,
      'setSeries',
    ).and.callThrough();
    const apply = spyOn(CutMarkersPlugin.prototype, 'apply').and.callThrough();
    const cuts = () => apply.calls.all().map((call) => call.args[0].cut);
    create(legacyShot());
    await until(() => cuts().length > 0);
    expect(cuts().at(-1)).toEqual([0, 30.025]);
    expect(setViewport).toHaveBeenCalledOnceWith({
      mode: 'range',
      from: 0,
      to: 30.025,
    });
    const root = drawn();
    const canvas = root.querySelector('canvas');

    component.onRangeInput(rangeInput(1.25, 2));
    await frame();
    component.onRangeInput(rangeInput(2.5, 20));
    await frame();

    expect(cuts().at(-1)).toEqual([2.5, 20]);
    expect(drawn()).toBe(root);
    expect(drawn().querySelector('canvas')).toBe(canvas);
    expect(mount).toHaveBeenCalledTimes(1);
    expect(setSeries).toHaveBeenCalledTimes(1);
  });

  it('draws at the width the dialog has once uPlot is loaded', async () => {
    let release: () => void = () => undefined;
    const loading = new Promise<void>((resolve) => (release = resolve));
    const started = spyOn(UplotRenderer.prototype, 'mount');
    started.and.callFake(async function (
      this: UplotRenderer,
      ...args: Parameters<UplotRenderer['mount']>
    ): Promise<void> {
      await loading;
      started.and.callThrough();
      await this.mount(...args);
    });
    create(legacyShot());
    await until(() => started.calls.count() > 0);

    element().style.width = '400px';
    await frame();
    await frame();
    release();
    await until(() => !!drawn()?.querySelector('canvas'));
    await frame();

    // Ionic's padding and card margins settle late; compare with the box itself.
    const wrap = drawn().querySelector<HTMLElement>('.u-wrap');
    const width = Math.floor(chart().getBoundingClientRect().width);
    expect(wrap.style.width).toBe(`${width}px`);
  });

  it('ignores a range event without two knobs', () => {
    create(legacyShot());

    component.onRangeInput({ detail: { value: 3 } } as unknown as Event);

    expect(component.cutRange()).toEqual({ lower: 0, upper: 30.025 });
  });

  it('follows the theme', async () => {
    const setDark = spyOn(UplotRenderer.prototype, 'setDark').and.callThrough();
    create(legacyShot());
    await until(() => !!drawn()?.querySelector('canvas'));

    dark.set(true);
    await frame();

    expect(setDark).toHaveBeenCalledWith(true);
  });

  it('still cuts when the graph cannot be drawn', async () => {
    spyOn(UplotRenderer.prototype, 'mount').and.rejectWith(
      new Error('chunk failed'),
    );
    create(legacyShot());
    await until(() => logError.calls.count() > 0);

    expect(logError).toHaveBeenCalledWith(
      'Cut graph could not be drawn',
      jasmine.any(Error),
    );
    component.onRangeInput(rangeInput(1.25, 2));
    component.save();
    expect(dismiss).toHaveBeenCalled();
  });

  describe('what a knob says after its value', () => {
    // In the words of the app, with the numbers of the device.
    beforeEach(() => {
      spyOnProperty(navigator, 'language').and.returnValue('en-US');
      const translate = TestBed.inject(TranslateService);
      translate.setTranslation('de', de);
      translate.use('de');
    });

    it('is the new duration and the new weight with the name of its amount', () => {
      create(legacyShot(), brew(ESPRESSO, { brew_beverage_quantity: 24 }));

      expect(component.cutSummary({ lower: 1.25, upper: 2 })).toBe(
        'neue Dauer 0.75 s, Getränkemenge: 12 g',
      );
    });

    it('names both weights of a brew with two scales', () => {
      create(
        Object.assign(new BrewFlow(), {
          weight: weights(0, 150, 290),
          weightSecond: weights(0, 80, 235),
        }),
        brew(POUR_OVER, { brew_quantity: 290, brew_beverage_quantity: 235 }),
      );

      expect(component.cutSummary({ lower: 0, upper: 1 })).toBe(
        'neue Dauer 1 s, Wassermenge: 150 g, Getränkemenge: 80 g',
      );
    });

    for (const [what, curve, said] of [
      [
        'names the amount that stays where the cup is lifted',
        { weight: weights(0, 150, -480) },
        'neue Dauer 2 s, Wassermenge: unverändert',
      ],
      [
        'is the new duration alone where nothing was weighed',
        { pressureFlow: legacyShot().pressureFlow },
        'neue Dauer 2 s',
      ],
    ] as const) {
      it(what, () => {
        create(
          Object.assign(new BrewFlow(), curve),
          brew(POUR_OVER, { brew_quantity: 300 }),
        );

        expect(component.cutSummary({ lower: 0, upper: 2 })).toBe(said);
      });
    }
  });

  describe('the amounts of the brew', () => {
    const water = weights(0, 150, 290, 300);
    let filter: Brew;

    beforeEach(() => {
      filter = brew(POUR_OVER, {
        brew_quantity: 300,
        brew_beverage_quantity: 260,
      });
    });

    function open(of: Brew, curves: Partial<BrewFlow>): void {
      create(Object.assign(new BrewFlow(), curves), of);
    }

    /** Saves a cut that ends at `upper` seconds: the water and the beverage after it. */
    function cutAt(upper: number, of: Brew): [number, number] {
      component.onRangeInput(rangeInput(0, upper));
      component.save();
      applyFlowCut(of, dismiss.calls.mostRecent().args[0] as FlowCutSave);
      return [of.brew_quantity, of.brew_beverage_quantity];
    }

    it('cuts the water of a filter brew and keeps its beverage', () => {
      open(filter, { weight: water });

      expect(cutAt(2, filter)).toEqual([290, 260]);
    });

    it('keeps the beverage of a filter brew that is cut again', () => {
      open(filter, { weight: water });
      cutAt(2, filter);
      const { flowProfile } = dismiss.calls.mostRecent().args[0] as FlowCutSave;
      fixture.componentRef.setInput('flowProfile', flowProfile);

      expect(cutAt(1, filter)).toEqual([150, 260]);
    });

    it('cuts the beverage of a filter brew too when a second scale weighed it', () => {
      open(filter, { weight: water, weightSecond: weights(0, 80, 235, 260) });

      expect(cutAt(2, filter)).toEqual([290, 235]);
    });

    it('cuts the beverage of an espresso and keeps a water it was given', () => {
      const espresso = brew(ESPRESSO, {
        brew_quantity: 50,
        brew_beverage_quantity: 36,
      });
      open(espresso, { weight: weights(0, 12, 34, 36) });

      expect(cutAt(2, espresso)).toEqual([50, 34]);
    });

    it('cuts the beverage of a filter brew from another app, which weighs the cup', () => {
      filter.customInformation = {
        visualizer_id: '',
        imported: { source: 'other', sourceName: 'Other app', schema: 1 },
      };
      open(filter, { weight: weights(0, 58, 230, 260) });

      expect(cutAt(2, filter)).toEqual([300, 230]);
    });

    for (const [machine, shotOf] of Object.entries(MACHINE_SHOTS)) {
      it(`cuts the beverage of a filter brew that took over a shot of the ${machine}, also when it is cut again`, () => {
        open(filter, shotOf([0, 58, 230, 260]));

        expect(cutAt(2, filter)).toEqual([300, 230]);
        const cut = dismiss.calls.mostRecent().args[0] as FlowCutSave;
        fixture.componentRef.setInput('flowProfile', cut.flowProfile);
        expect(cutAt(1, filter)).toEqual([300, 58]);
      });
    }

    it('cuts the water of a filter brew that copied the shot of an earlier one with the settings of the machine', () => {
      filter.preparationDeviceBrew = {
        type: PreparationDeviceType.METICULOUS,
        params: { chosenProfileId: '', shotId: 'a1', shotTimestamp: 1 },
      };
      open(filter, { weight: water });

      expect(cutAt(2, filter)).toEqual([290, 260]);
    });

    it('keeps the amounts of a brew that nothing was weighed of', () => {
      const temperatureFlow = [0, 1, 2, 3].map((second) => ({
        brew_time: second.toFixed(1),
        timestamp: `00:00:0${second}.000`,
        actual_temperature: 93,
        old_temperature: 93,
      }));
      open(filter, { temperatureFlow });

      expect(cutAt(2, filter)).toEqual([300, 260]);
    });

    for (const [what, grams] of [
      ['whose machine has no scale', [0, 0, 0, 0]],
      ['whose cup was lifted before the end', [0, 36, -150, -150]],
    ] as const) {
      it(`keeps the beverage of a shot ${what}`, () => {
        const espresso = brew(ESPRESSO, { brew_beverage_quantity: 36 });
        open(espresso, { weight: weights(...grams) });
        cutAt(2, espresso);

        expect(espresso.brew_beverage_quantity).toBe(36);
      });
    }

    it('leaves an amount empty that was not entered', () => {
      const empty = brew(POUR_OVER, {
        brew_quantity: 0,
        brew_beverage_quantity: 0,
      });
      open(empty, { weight: water, weightSecond: water });

      expect(cutAt(2, empty)).toEqual([0, 0]);
    });

    describe('as the dialog tells them', () => {
      const NEW_WEIGHT = 'CUT_FLOW_PROFILE_NEW_WEIGHT';
      const UNCHANGED = 'CUT_FLOW_PROFILE_WEIGHT_UNCHANGED';
      const NEW_DURATION = 'CUT_FLOW_PROFILE_NEW_DURATION';
      const WATER = 'BREW_DATA_BREW_QUANTITY';
      const BEVERAGE = 'BREW_DATA_BREW_BEVERAGE_QUANTITY';

      /** The lines below each label, for a cut that ends at `upper` seconds. */
      async function told(upper: number): Promise<Record<string, string[]>> {
        component.onRangeInput(rangeInput(0, upper));
        await fixture.whenStable();
        return Object.fromEntries(
          [...element().querySelectorAll('.field-label')].map((label) => [
            textOf(label),
            [...label.parentElement.querySelectorAll('p')].map(textOf),
          ]),
        );
      }

      it('are the water alone of a filter brew that one scale weighed', async () => {
        open(filter, { weight: water });

        expect(await told(2)).toEqual({
          [NEW_WEIGHT]: [`${WATER}: 290.0 g`],
          [NEW_DURATION]: ['2.0s'],
        });
      });

      it('are the water and the beverage when a second scale weighed too', async () => {
        open(filter, { weight: water, weightSecond: weights(0, 80, 235, 260) });

        expect(await told(2)).toEqual({
          [NEW_WEIGHT]: [`${WATER}: 290.0 g`, `${BEVERAGE}: 235.0 g`],
          [NEW_DURATION]: ['2.0s'],
        });
      });

      it('leave out one that was not entered, which the cut leaves empty', async () => {
        filter.brew_quantity = 0;
        open(filter, { weight: water, weightSecond: weights(0, 80, 235, 260) });

        expect(await told(2)).toEqual({
          [NEW_WEIGHT]: [`${BEVERAGE}: 235.0 g`],
          [NEW_DURATION]: ['2.0s'],
        });
      });

      for (const [what, grams] of [
        ['a machine without a scale records 0 g', [0, 0, 0, 0]],
        ['the cup is lifted', [0, 150, -480, -480]],
      ] as const) {
        it(`are unchanged where ${what}`, async () => {
          open(filter, { weight: weights(...grams) });

          expect(await told(2)).toEqual({
            [NEW_WEIGHT]: [`${WATER}: ${UNCHANGED}`],
            [NEW_DURATION]: ['2.0s'],
          });
        });
      }

      it('are missing where nothing was weighed', async () => {
        const pressureFlow = legacyShot().pressureFlow.slice(0, 2);
        open(filter, { pressureFlow });

        expect(await told(2)).toEqual({ [NEW_DURATION]: ['2.0s'] });
      });
    });
  });
});
