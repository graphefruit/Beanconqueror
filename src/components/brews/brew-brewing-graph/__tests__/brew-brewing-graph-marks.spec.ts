import { signal, type WritableSignal } from '@angular/core';

import {
  linkScale,
  SayingScale,
} from '../../../../brew-session/__tests__/linked-scale';
import type { BrewMachine } from '../../../../brew-session/machines/brew-machine';
import type { WeightStops } from '../../../../brew-session/weight-stops';
import { Brew } from '../../../../classes/brew/brew';
import { Preparation } from '../../../../classes/preparation/preparation';
import { PreparationDeviceType } from '../../../../classes/preparationDevice';
import { PREPARATION_STYLE_TYPE } from '../../../../enums/preparations/preparationStyleTypes';
import type { Box, ChartAnnotation } from '../../graph/brew-chart-port';
import { BrewBrewingGraphComponent } from '../brew-brewing-graph.component';
import { linkSensorsOf } from './link-sensors-of';
import { linkMachineOf } from './machine-of-form';
import { recorderWith } from './recorder-with';
import { sourcesWith } from './sources-with';

const TEXTS: Record<string, string> = {
  BREW_DATA_COFFEE_FIRST_DRIP_TIME: 'First drip time',
  GRAPH_MARK_STOP_AT_WEIGHT: 'Stop at weight {{weight}} g',
  'A11Y.FLOW_PROFILE_GRAPH': 'Flow profile graph',
  'A11Y.GRAPH_VALUES_AS_TEXT': '{{graph}}.',
  'A11Y.GRAPH_MARKS': 'Marked: {{marks}}.',
  'A11Y.GRAPH_MARK_AT': '{{name}} at {{time}}',
  'A11Y.GRAPH_MARK_STOP_AT_WEIGHT': 'Stop at weight {{weight}} grams',
  'A11Y.GRAPH_MARK_CHANGE': '{{name}} {{time}}, change',
};

const sanremo = () => ({
  type: PreparationDeviceType.SANREMO_YOU,
  connected: true,
  driver: {},
});

class FakeRenderer {
  public readonly marks: (readonly ChartAnnotation[])[] = [];
  public box: Box | null = null;
  public setAnnotations(list: readonly ChartAnnotation[]): void {
    this.marks.push(list);
  }
  public markBox(): Box | null {
    return this.box;
  }
}

/** The marks of the brew form's graph: blooming, first drip, stop weight. */
describe('BrewBrewingGraphComponent marks', () => {
  let component: BrewBrewingGraphComponent;
  let data: Brew;
  let form: FakeRenderer;
  let maximized: FakeRenderer;
  let showTimeOverlay: jasmine.Spy;

  beforeEach(() => {
    const preparation = new Preparation();
    preparation.style_type = PREPARATION_STYLE_TYPE.ESPRESSO;
    data = new Brew();
    spyOn(data, 'getPreparation').and.returnValue(preparation);
    form = new FakeRenderer();
    maximized = new FakeRenderer();
    showTimeOverlay = jasmine.createSpy('showTimeOverlay').and.resolveTo();
    const { link } = linkScale(new SayingScale());
    link.holdForRecording();
    component = Object.assign(
      Object.create(BrewBrewingGraphComponent.prototype),
      {
        awaitsShot: signal(false),
        data,
        renderer: form,
        maximizedRenderer: maximized,
        marks: [],
        marksKey: '',
        graphLabel: signal(''),
        firstDripButton: signal<string | null>(null),
        scaleLink: link,
        // A configured webhook, so every test shows where it does not count.
        settings: {
          brew_by_weight_webhook: { active: true, url: 'https://example.org' },
        },
        translate: {
          instant: (key: string, params: Record<string, string> = {}) =>
            (TEXTS[key] ?? key).replace(/{{(\w+)}}/g, (_, n) => params[n]),
          getCurrentLang: () => 'en',
        },
        brewComponent: {
          brewFirstDripTime: { showTimeOverlay },
        },
      },
    );
    linkMachineOf(component);
  });

  const stopsOf = (graph: BrewBrewingGraphComponent) =>
    (graph as unknown as { weightStops: WeightStops }).weightStops;

  /** The brew has begun without a machine to end it, so the webhook does at so many grams. */
  function holdWebhook(grams: number): void {
    data.brew_beverage_quantity = grams;
    stopsOf(component).start();
  }

  /** The machine names the program of a barista shot, which is stopped at so many grams; null for none. */
  function nameShot(grams: number | null): void {
    const weightStops = stopsOf(component);
    component.baristamode = true;
    weightStops.forget();
    weightStops.nameShot({
      runningShot: () => ({ program: 'P1' }),
      weightStop: () => grams && { grams, lag: 1, ahead: true },
    } as unknown as BrewMachine);
  }

  it('hands the marks to both graphs only when they change', () => {
    data.coffee_first_drip_time = 7;
    component.ngDoCheck();
    component.ngDoCheck();

    expect(form.marks.length).toBe(1);
    expect(maximized.marks.length).toBe(1);
    expect(form.marks[0]).toEqual([
      {
        id: 'firstDrip',
        kind: 'vline',
        t: 7,
        label: 'First drip time',
        symbol: 'drop',
        tappable: true,
      },
    ]);

    data.coffee_first_drip_time = 8;
    component.ngDoCheck();
    expect(form.marks.length).toBe(2);
  });

  it('names the marks for screen readers and offers the first drip button', () => {
    data.coffee_first_drip_time = 7;
    holdWebhook(36);
    component.ngDoCheck();

    expect(component.graphLabel()).toBe(
      'Flow profile graph. Marked: First drip time at 0:07, Stop at weight 36.0 grams.',
    );
    expect(component.firstDripButton()).toBe('First drip time 0:07, change');
  });

  it('marks the webhook weight the brew started with, without a machine', () => {
    holdWebhook(40);
    component.ngDoCheck();
    expect(form.marks[0][0]).toEqual(
      jasmine.objectContaining({ id: 'target', y: 40 }),
    );
  });

  it('marks the barista program weight while the machine is connected', () => {
    linkMachineOf(component, sanremo);
    holdWebhook(30);
    nameShot(38);
    component.ngDoCheck();
    expect(form.marks[0]).toEqual([
      jasmine.objectContaining({ id: 'target', y: 38 }),
    ]);

    nameShot(null);
    component.ngDoCheck();
    expect(form.marks[1]).toEqual([]);
  });

  it('marks no barista program weight for a shot without a scale, as nothing stops', () => {
    linkMachineOf(component, sanremo);
    Object.assign(component, { scaleLink: linkScale(null).link });
    nameShot(38);
    component.ngDoCheck();
    expect(form.marks[0]).toEqual([]);
  });

  it('marks no barista program weight while the machine is not connected, as nothing stops', () => {
    nameShot(38);
    component.ngDoCheck();
    expect(form.marks[0]).toEqual([]);
  });

  describe('stop weight of the machine', () => {
    let connected: WritableSignal<boolean>;

    beforeEach(() => {
      connected = signal(true);
      data.preparationDeviceBrew = {
        type: PreparationDeviceType.MOVE2,
        params: { stopAtWeight: 36 },
      };
      data.getPreparation().connectedPreparationDevice.type =
        PreparationDeviceType.MOVE2;
      linkMachineOf(component, () => ({
        ...data.preparationDeviceBrew,
        connected: connected(),
        driver: connected() ? {} : undefined,
      }));
    });

    it('is marked while the machine is connected and can stop the brew', () => {
      component.ngDoCheck();
      expect(form.marks[0]).toEqual([
        jasmine.objectContaining({ id: 'target', y: 36 }),
      ]);
    });

    it('is not marked while the machine is not connected, as nothing stops', () => {
      connected.set(false);
      component.ngDoCheck();
      expect(form.marks[0]).toEqual([]);
    });

    it('is marked for a saved brew being edited, connected or not, like in its details', () => {
      connected.set(false);
      Object.assign(component, { isEdit: true });
      component.ngDoCheck();
      expect(form.marks[0]).toEqual([
        jasmine.objectContaining({ id: 'target', y: 36 }),
      ]);
    });

    it('ignores a webhook that would fire earlier, as the machine stops the brew', () => {
      connected.set(false);
      holdWebhook(30);
      connected.set(true);
      component.ngDoCheck();
      expect(form.marks[0]).toEqual([
        jasmine.objectContaining({ id: 'target', y: 36 }),
      ]);
    });

    it('is the stop weight chosen for a new brew, not a barista program weight', () => {
      nameShot(38);
      component.baristamode = false;
      component.ngDoCheck();
      expect(form.marks[0]).toEqual([
        jasmine.objectContaining({ id: 'target', y: 36 }),
      ]);
    });

    it('is none for a Xenia that runs a script of its own at weight, beside which the webhook stops the brew', () => {
      data.preparationDeviceBrew = {
        type: PreparationDeviceType.XENIA,
        params: {
          scriptStartId: 2,
          scriptAtWeightReachedId: 5,
          scriptAtWeightReachedNumber: 40,
        },
      };
      data.getPreparation().connectedPreparationDevice.type =
        PreparationDeviceType.XENIA;
      component.ngDoCheck();
      expect(form.marks[0]).toEqual([]);

      connected.set(false);
      holdWebhook(30);
      connected.set(true);
      component.ngDoCheck();
      expect(form.marks[1]).toEqual([
        jasmine.objectContaining({ id: 'target', y: 30 }),
      ]);
    });
  });

  it('offers no button where the first drip has no field to change it', () => {
    Object.assign(component, { brewComponent: {} });
    data.coffee_first_drip_time = 7;
    component.ngDoCheck();
    expect(component.firstDripButton()).toBeNull();
    expect(form.marks[0][0].tappable).toBeUndefined();
  });

  it('does nothing before it has a brew', () => {
    Object.assign(component, { data: undefined });
    component.ngDoCheck();
    expect(form.marks).toEqual([]);
  });

  it('opens the time input of the first drip from its mark', () => {
    const event = new MouseEvent('click');
    component.correctFirstDrip(event);
    expect(showTimeOverlay).toHaveBeenCalledWith(event);
  });

  it('finds the first drip label in the graph that is shown', () => {
    form.box = { x: 1, y: 2, w: 44, h: 44 };
    maximized.box = { x: 5, y: 6, w: 44, h: 44 };
    expect(component.firstDripBox(false)).toEqual(form.box);
    expect(component.firstDripBox(true)).toEqual(maximized.box);
    Object.assign(component, { maximizedRenderer: null });
    expect(component.firstDripBox(true)).toBeNull();
  });
});

/**
 * A first drip the form took over (repeat or last brew) or kept from the run
 * before a reset belongs to another shot; the scale finds it again. The start
 * also arms the webhook, whose weight the graph marks.
 */
describe('BrewBrewingGraphComponent new timer run', () => {
  let component: BrewBrewingGraphComponent;
  let data: Brew;
  let form: FakeRenderer;
  let initTimer: jasmine.Spy;
  let style: PREPARATION_STYLE_TYPE;

  beforeEach(() => {
    style = PREPARATION_STYLE_TYPE.ESPRESSO;
    data = new Brew();
    data.coffee_first_drip_time = 8;
    data.coffee_first_drip_time_milliseconds = 300;
    spyOn(data, 'getPreparation').and.callFake(() =>
      Object.assign(new Preparation(), { style_type: style }),
    );
    const scale = new SayingScale();
    form = new FakeRenderer();
    initTimer = jasmine.createSpy('initTimer');
    component = Object.assign(
      Object.create(BrewBrewingGraphComponent.prototype),
      {
        awaitsShot: signal(false),
        data,
        renderer: form,
        maximizedRenderer: null,
        marks: [],
        marksKey: '',
        graphLabel: signal(''),
        firstDripButton: signal<string | null>(null),
        translate: {
          instant: (key: string) => key,
          getCurrentLang: () => 'en',
        },
        isEdit: false,
        baristamode: false,
        ...recorderWith(),
        ...sourcesWith(() => ({ scale: true })),
        platform: { is: () => true },
        settings: { bluetooth_command_delay: 0 },
        textToSpeech: jasmine.createSpyObj('TextToSpeechService', [
          'speakInFull',
        ]),
        uiAlert: jasmine.createSpyObj('UIAlert', {
          showLoadingSpinner: Promise.resolve(),
          hideLoadingSpinner: Promise.resolve(),
        }),
        scaleLink: linkScale(scale).link,
        bleManager: jasmine.createSpyObj('CoffeeBluetoothDevicesService', {
          getScale: scale,
        }),
        weightDelivered: signal(true),
        brewComponent: {
          brewFirstDripTime: { initTimer },
          maximizeFlowGraphIsShown: true,
          timer: { isTimerRunning: () => false },
        },
      },
    );
    for (const method of [
      'deattachToWeightChange',
      'deattachToFlowChange',
      'deattachToTextToSpeedChange',
      'attachToScaleWeightChange',
      'attachToFlowChange',
      'attachToTextToSpeechChange',
      'updateChart',
      'redrawGraph',
    ] as const) {
      spyOn(component, method).and.stub();
    }
    linkSensorsOf(component);
    linkMachineOf(component);
  });

  afterEach(() => component.scaleLink.dispose());

  function drip(): [number, number] {
    return [
      data.coffee_first_drip_time,
      data.coffee_first_drip_time_milliseconds,
    ];
  }

  it('clears the first drip of a repeated espresso when the timer starts', async () => {
    await component.timerStarted('button');

    expect(drip()).toEqual([0, 0]);
    expect(initTimer).toHaveBeenCalledTimes(1);
  });

  it('clears the first drip of the run before a reset', async () => {
    await component.timerReset(undefined);

    expect(drip()).toEqual([0, 0]);
    expect(initTimer).toHaveBeenCalledTimes(1);
  });

  it('keeps the first drip where the app does not find it itself', async () => {
    style = PREPARATION_STYLE_TYPE.POUR_OVER;
    await component.timerStarted('button');
    expect(drip()).withContext('filter').toEqual([8, 300]);

    style = PREPARATION_STYLE_TYPE.ESPRESSO;
    Object.assign(component, { weightDelivered: signal(false) });
    await component.timerStarted('button');
    expect(drip()).withContext('no weight').toEqual([8, 300]);

    Object.assign(component, {
      weightDelivered: signal(true),
      baristamode: true,
    });
    await component.timerStarted('button');
    expect(drip()).withContext('barista page').toEqual([8, 300]);

    Object.assign(component, {
      baristamode: false,
      brewComponent: {
        ...component.brewComponent,
        brewFirstDripTime: undefined,
      },
    });
    await component.timerStarted('button');
    expect(drip()).withContext('no field').toEqual([8, 300]);
    expect(initTimer).not.toHaveBeenCalled();
  });

  it('marks the saved stop of an edited brew only until its timer runs again', async () => {
    data.preparationDeviceBrew = {
      type: PreparationDeviceType.MOVE2,
      params: { stopAtWeight: 36 },
    };
    const preparation = Object.assign(new Preparation(), { style_type: style });
    preparation.connectedPreparationDevice.type = PreparationDeviceType.MOVE2;
    (data.getPreparation as jasmine.Spy).and.returnValue(preparation);
    const target = (marks: readonly ChartAnnotation[]) =>
      marks.filter((mark) => mark.id === 'target');
    Object.assign(component, { isEdit: true });
    component.ngDoCheck();
    expect(target(form.marks[0]))
      .withContext('saved run')
      .toEqual([jasmine.objectContaining({ y: 36 })]);

    await component.timerReset(undefined);
    component.ngDoCheck();
    expect(target(form.marks[1]))
      .withContext('reset, the machine is not connected')
      .toEqual([]);
  });

  describe('stop weight of the webhook', () => {
    const webhook = { active: true, url: 'https://example.org/stop' };

    async function markedAfterStart(
      values: Record<string, unknown>,
    ): Promise<readonly ChartAnnotation[]> {
      data.brew_beverage_quantity = 40;
      Object.assign(component, values);
      await component.timerStarted('button');
      component.ngDoCheck();
      return form.marks[0].filter((mark) => mark.id === 'target');
    }

    it('is the weight a new brew without a machine starts it with', async () => {
      expect(
        await markedAfterStart({
          settings: {
            bluetooth_command_delay: 0,
            brew_by_weight_webhook: webhook,
          },
        }),
      ).toEqual([jasmine.objectContaining({ y: 40 })]);
    });

    it('is none where the webhook takes no part', async () => {
      for (const [name, values] of [
        [
          'switched off',
          {
            settings: {
              bluetooth_command_delay: 0,
              brew_by_weight_webhook: { ...webhook, active: false },
            },
          },
        ],
        [
          'without address',
          {
            settings: {
              bluetooth_command_delay: 0,
              brew_by_weight_webhook: { ...webhook, url: ' ' },
            },
          },
        ],
        [
          'barista mode',
          {
            baristamode: true,
            settings: {
              bluetooth_command_delay: 0,
              brew_by_weight_webhook: webhook,
            },
          },
        ],
      ] as const) {
        form.marks.length = 0;
        Object.assign(component, { marksKey: 'none' });
        expect(await markedAfterStart(values))
          .withContext(name)
          .toEqual([]);
      }
    });
  });
});
