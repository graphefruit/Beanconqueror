import { signal } from '@angular/core';

import { SayingScale } from '../../../../brew-session/__tests__/linked-scale';
import {
  SessionByHand,
  type HandMachine,
} from '../../../../brew-session/__tests__/session-by-hand';
import {
  BARISTA_SERIES,
  BREW_FORM,
  STORED_BREW,
  type BrewMode,
} from '../../../../brew-session/brew-modes';
import type { BrewMachine } from '../../../../brew-session/machines/brew-machine';
import { Brew } from '../../../../classes/brew/brew';
import { Preparation } from '../../../../classes/preparation/preparation';
import { PreparationDeviceType } from '../../../../classes/preparationDevice';
import { PREPARATION_STYLE_TYPE } from '../../../../enums/preparations/preparationStyleTypes';
import type { ISettings } from '../../../../interfaces/settings/iSettings';
import type { Box, ChartAnnotation } from '../../graph/brew-chart-port';
import type { BrewBrewingGraphComponent } from '../brew-brewing-graph.component';
import { formOf } from './form-of';
import { graphOn } from './graph-on';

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

const SANREMO: HandMachine = {
  type: PreparationDeviceType.SANREMO_YOU,
  connected: true,
  driver: {},
};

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
  let hand: SessionByHand;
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
    open();
  });

  afterEach(() => hand.run.dispose());

  /** The graph of such a brew, on a scale. */
  function open(mode: BrewMode = BREW_FORM): void {
    hand?.run.dispose();
    hand = new SessionByHand({
      mode,
      // A configured webhook, so every test shows where it does not count.
      settings: {
        brew_by_weight_webhook: { active: true, url: 'https://example.org' },
      } as Partial<ISettings>,
    });
    hand.connect(new SayingScale());
    hand.run.parts.scaleLink.holdForRecording();
    component = graphOn(hand, {
      data,
      renderer: form,
      maximizedRenderer: maximized,
      marks: [],
      marksKey: '',
      graphLabel: signal(''),
      firstDripButton: signal<string | null>(null),
      baristamode: mode === BARISTA_SERIES,
      isEdit: mode === STORED_BREW,
      translate: {
        instant: (key: string, params: Record<string, string> = {}) =>
          (TEXTS[key] ?? key).replace(/{{(\w+)}}/g, (_, n) => params[n]),
        getCurrentLang: () => 'en',
      },
      brewComponent: { brewFirstDripTime: { showTimeOverlay } },
    });
  }

  /** The brew has begun without a machine to end it, so the webhook does at so many grams. */
  function holdWebhook(grams: number): void {
    hand.choose({ beverage: grams });
    hand.run.parts.weightStops.start();
  }

  /** The machine names the program of a barista shot, which is stopped at so many grams; null for none. */
  function nameShot(grams: number | null): void {
    const { weightStops } = hand.run.parts;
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
    open(BARISTA_SERIES);
    holdWebhook(30);
    hand.connectMachine(SANREMO);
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
    open(BARISTA_SERIES);
    hand.connectMachine(SANREMO);
    hand.connect(null);
    hand.run.parts.scaleLink.releaseRecording();
    nameShot(38);
    component.ngDoCheck();
    expect(form.marks[0]).toEqual([]);
  });

  it('marks no barista program weight while the machine is not connected, as nothing stops', () => {
    open(BARISTA_SERIES);
    nameShot(38);
    component.ngDoCheck();
    expect(form.marks[0]).toEqual([]);
  });

  describe('stop weight of the machine', () => {
    const { MOVE2, XENIA } = PreparationDeviceType;

    beforeEach(() => {
      choose(MOVE2, { stopAtWeight: 36 });
      connect();
    });

    /** At the machine of the method, as it is stored with the brew. */
    function choose(type: PreparationDeviceType, params: object): void {
      data.preparationDeviceBrew = { type, params };
      data.getPreparation().connectedPreparationDevice.type = type;
    }

    function connect(connected = true): void {
      hand.connectMachine({
        ...data.preparationDeviceBrew,
        connected,
        driver: connected ? {} : undefined,
      });
    }

    it('is marked while the machine is connected and can stop the brew', () => {
      component.ngDoCheck();
      expect(form.marks[0]).toEqual([
        jasmine.objectContaining({ id: 'target', y: 36 }),
      ]);
    });

    it('is not marked while the machine is not connected, as nothing stops', () => {
      connect(false);
      component.ngDoCheck();
      expect(form.marks[0]).toEqual([]);
    });

    it('is marked for a saved brew being edited, connected or not, like in its details', () => {
      open(STORED_BREW);
      connect(false);
      component.ngDoCheck();
      expect(form.marks[0]).toEqual([
        jasmine.objectContaining({ id: 'target', y: 36 }),
      ]);
    });

    it('ignores a webhook that would fire earlier, as the machine stops the brew', () => {
      connect(false);
      holdWebhook(30);
      connect();
      component.ngDoCheck();
      expect(form.marks[0]).toEqual([
        jasmine.objectContaining({ id: 'target', y: 36 }),
      ]);
    });

    it('is the stop weight chosen for a new brew, not a barista program weight', () => {
      nameShot(38);
      component.ngDoCheck();
      expect(form.marks[0]).toEqual([
        jasmine.objectContaining({ id: 'target', y: 36 }),
      ]);
    });

    it('is none for a Xenia that runs a script of its own at weight, beside which the webhook stops the brew', () => {
      choose(XENIA, {
        scriptStartId: 2,
        scriptAtWeightReachedId: 5,
        scriptAtWeightReachedNumber: 40,
      });
      connect();
      component.ngDoCheck();
      expect(form.marks[0]).toEqual([]);

      connect(false);
      holdWebhook(30);
      connect();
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
  let hand: SessionByHand;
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
    form = new FakeRenderer();
    initTimer = jasmine.createSpy('initTimer');
    open();
  });

  afterEach(() => hand.run.dispose());

  /** The graph of such a brew, which stands on a scale. */
  function open(
    mode: BrewMode = BREW_FORM,
    settings: Partial<ISettings> = {},
  ): void {
    hand?.run.dispose();
    hand = new SessionByHand({
      mode,
      settings: { bluetooth_command_delay: 0, ...settings },
    });
    hand.choose({ style });
    hand.connect(new SayingScale());
    component = graphOn(hand, {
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
      isEdit: mode === STORED_BREW,
      baristamode: mode === BARISTA_SERIES,
      platform: { is: () => true },
      textToSpeech: jasmine.createSpyObj('TextToSpeechService', [
        'speakInFull',
      ]),
      uiAlert: jasmine.createSpyObj('UIAlert', {
        showLoadingSpinner: Promise.resolve(),
        hideLoadingSpinner: Promise.resolve(),
      }),
      bleManager: { getScale: () => hand.devices.scale() },
      brewComponent: formOf(data, {
        session: () => hand.run,
        baristamode: mode === BARISTA_SERIES,
        brewFirstDripTime: { initTimer },
        maximizeFlowGraphIsShown: true,
      }),
    });
    for (const method of [
      'deattachToTextToSpeedChange',
      'attachToTextToSpeechChange',
      'updateChart',
      'redrawGraph',
    ] as const) {
      spyOn(component, method).and.stub();
    }
  }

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

  it('keeps the first drip where the app does not find it itself', async () => {
    style = PREPARATION_STYLE_TYPE.POUR_OVER;
    open();
    await component.timerStarted('button');
    expect(drip()).withContext('filter').toEqual([8, 300]);

    style = PREPARATION_STYLE_TYPE.ESPRESSO;
    open();
    hand.connect(null);
    await component.timerStarted('button');
    expect(drip()).withContext('no weight').toEqual([8, 300]);

    open(BARISTA_SERIES);
    await component.timerStarted('button');
    expect(drip()).withContext('barista page').toEqual([8, 300]);

    open();
    Object.assign(component.brewComponent, { brewFirstDripTime: undefined });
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
    open(STORED_BREW);
    component.ngDoCheck();
    expect(target(form.marks[0]))
      .withContext('saved run')
      .toEqual([jasmine.objectContaining({ y: 36 })]);

    await component.timerReset();
    component.ngDoCheck();
    expect(target(form.marks[1]))
      .withContext('reset, the machine is not connected')
      .toEqual([]);
  });

  describe('stop weight of the webhook', () => {
    const webhook = { active: true, url: 'https://example.org/stop' };

    async function markedAfterStart(
      changed: Partial<typeof webhook> = {},
      mode?: BrewMode,
    ): Promise<readonly ChartAnnotation[]> {
      open(mode, {
        brew_by_weight_webhook: { ...webhook, ...changed },
      } as Partial<ISettings>);
      hand.choose({ style, beverage: 40 });
      await component.timerStarted('button');
      component.ngDoCheck();
      return form.marks[0].filter((mark) => mark.id === 'target');
    }

    it('is the weight a new brew without a machine starts it with', async () => {
      expect(await markedAfterStart()).toEqual([
        jasmine.objectContaining({ y: 40 }),
      ]);
    });

    it('is none where the webhook takes no part', async () => {
      const without: Record<string, Parameters<typeof markedAfterStart>> = {
        'switched off': [{ active: false }],
        'without address': [{ url: ' ' }],
        'barista mode': [{}, BARISTA_SERIES],
      };
      for (const [name, how] of Object.entries(without)) {
        form.marks.length = 0;
        expect(await markedAfterStart(...how))
          .withContext(name)
          .toEqual([]);
      }
    });
  });
});
