import { signal } from '@angular/core';

import { NEVER, Subject } from 'rxjs';

import {
  linkScale,
  SayingScale,
} from '../../../../brew-session/__tests__/linked-scale';
import { BrewFlow } from '../../../../classes/brew/brewFlow';
import { Preparation } from '../../../../classes/preparation/preparation';
import { Settings } from '../../../../classes/settings/settings';
import { PREPARATION_STYLE_TYPE } from '../../../../enums/preparations/preparationStyleTypes';
import type { LiveReading } from '../../../../stores/brews/live-view-rules';
import { BrewBrewingGraphComponent } from '../brew-brewing-graph.component';
import { CoveredText } from '../covered-text';
import { recorderWith } from './recorder-with';

describe('BrewBrewingGraphComponent live values of the scale', () => {
  let graph: BrewBrewingGraphComponent;
  let scale: SayingScale;
  let readings: LiveReading[];
  const el = (): { nativeElement: HTMLElement } => ({
    nativeElement: document.createElement('span'),
  });

  function create(fields: Record<string, unknown> = {}): void {
    readings = [];
    const sent = new Subject<LiveReading>();
    sent.subscribe((reading) => readings.push(reading));
    scale = new SayingScale();
    scale.weigh(36.04);
    const flow = new BrewFlow();
    flow.realtimeFlow.push({ flow_value: 2.456 } as never);
    flow.realtimeFlowSecond.push({ flow_value: 1.234 } as never);
    flow.waterFlow.push({ value: 1 } as never, { value: 2 } as never);
    graph = Object.assign(Object.create(BrewBrewingGraphComponent.prototype), {
      formText: new CoveredText(),
      awaitsShot: signal(false),
      baristamode: false,
      ...recorderWith(flow),
      data: { grind_weight: 18 },
      uiHelper: {
        toFixedIfNecessary: (value: number, digits: number) =>
          +Number(value).toFixed(digits),
      },
      scaleLink: linkScale(scale).link,
      readings: sent,
      smartScaleWeightEl: el(),
      smartScaleWeightPerSecondEl: el(),
      smartScaleAvgFlowPerSecondEl: el(),
      smartScaleBrewRatio: el(),
      smartScaleSecondWeightEl: el(),
      smartScaleWeightSecondPerSecondEl: el(),
      ...fields,
    }) as BrewBrewingGraphComponent;
  }

  const text = (name: string): string =>
    (graph as unknown as Record<string, { nativeElement: HTMLElement }>)[name]
      .nativeElement.textContent;

  it('writes weight, flow, average flow and ratio of the scale into the form', () => {
    create();

    graph.setActualSmartInformation();

    expect(text('smartScaleWeightEl')).toBe('36 g');
    expect(text('smartScaleWeightPerSecondEl')).toBe('2.46 g/s');
    expect(text('smartScaleAvgFlowPerSecondEl')).toBe('Ø 1.5 g/s');
    expect(text('smartScaleBrewRatio')).toBe('(1 / 2.00)');
  });

  it('takes a weight that is handed in over the reading of the scale', () => {
    create();

    graph.setActualSmartInformation(45);

    expect(text('smartScaleWeightEl')).toBe('45 g');
    expect(text('smartScaleBrewRatio')).toBe('(1 / 2.50)');
  });

  it('leaves the ratio open without a dose or a weight', () => {
    create({ data: { grind_weight: 0 } });

    graph.setActualSmartInformation();

    expect(text('smartScaleBrewRatio')).toBe('(1 / ?)');
  });

  it('hands weight and flow on as one reading', () => {
    create();

    graph.setActualSmartInformation();

    expect(readings).toEqual([{ weight: 36, flow: 2.46 }]);
  });

  it('writes nothing in the plain barista mode', () => {
    create({ baristamode: true, showAdvancedBarista: false });

    graph.setActualSmartInformation();

    expect(text('smartScaleWeightEl')).toBe('');
    expect(readings).toEqual([]);
  });

  it('writes nothing while a full-screen view covers the form, which gets the reading', () => {
    create();
    (graph as unknown as { formText: CoveredText }).formText.setCovered(true);

    graph.setActualSmartInformation();

    expect(text('smartScaleWeightEl')).toBe('');
    expect(readings.length).toBe(1);
  });

  it('writes the weight and flow of the second scale', () => {
    create();

    graph.setActualSmartSecondInformation(120.26);

    expect(text('smartScaleSecondWeightEl')).toBe('120.3 g');
    expect(text('smartScaleWeightSecondPerSecondEl')).toBe('1.23 g/s');
  });

  describe('the ratio of the brew', () => {
    const { ESPRESSO, POUR_OVER } = PREPARATION_STYLE_TYPE;
    let publishBrewRatio: jasmine.Spy;

    const createFor = (style_type: PREPARATION_STYLE_TYPE) => {
      publishBrewRatio = jasmine.createSpy('publishBrewRatio');
      create({
        data: {
          brew_beverage_quantity: 36,
          getPreparation: () =>
            Object.assign(new Preparation(), { style_type }),
        },
        uiSettingsStorage: { getSettings: () => new Settings() },
        canvaContainer: el(),
        preparationStyle: signal(undefined),
        bleManager: { attachOnEvent: () => NEVER },
        changeDetectorRef: { markForCheck: () => undefined },
        brewComponent: {
          publishBrewRatio,
          takeWeighed: (amount: 'brew_beverage_quantity', grams: number) =>
            (graph.data[amount] = grams),
        },
      });
    };

    it('is worked out anew when someone tares the scale', () => {
      createFor(ESPRESSO);
      graph.ngOnInit();
      graph['graphSizes'].disconnect();

      scale.tareEvent.emit(undefined);

      expect(graph.data.brew_beverage_quantity).toBe(0);
      expect(publishBrewRatio).toHaveBeenCalledTimes(1);
    });

    it('is worked out anew with the coffee on the second cell', () => {
      createFor(POUR_OVER);

      graph['__setScaleSecondWeight'](250);

      expect(graph.data.brew_beverage_quantity).toBe(250);
      expect(publishBrewRatio).toHaveBeenCalledTimes(1);
    });
  });

  it('shows 0 when no scale is connected', () => {
    create({ scaleLink: linkScale(null).link });

    graph.setActualSmartInformation();

    expect(text('smartScaleWeightEl')).toBe('0 g');
  });
});
