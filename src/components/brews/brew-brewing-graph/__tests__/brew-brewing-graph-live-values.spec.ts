import { Subject } from 'rxjs';

import { BrewFlow } from '../../../../classes/brew/brewFlow';
import type { LiveReading } from '../../../../stores/brews/live-view-rules';
import { BrewBrewingGraphComponent } from '../brew-brewing-graph.component';
import { CoveredText } from '../covered-text';
import { recorderWith } from './recorder-with';

describe('BrewBrewingGraphComponent live values of the scale', () => {
  let graph: BrewBrewingGraphComponent;
  let readings: LiveReading[];
  let scale: { getWeight: jasmine.Spy; getSecondWeight: jasmine.Spy };
  const el = (): { nativeElement: HTMLElement } => ({
    nativeElement: document.createElement('span'),
  });

  function create(fields: Record<string, unknown> = {}): void {
    readings = [];
    const sent = new Subject<LiveReading>();
    sent.subscribe((reading) => readings.push(reading));
    scale = {
      getWeight: jasmine.createSpy('getWeight').and.returnValue(36.04),
      getSecondWeight: jasmine
        .createSpy('getSecondWeight')
        .and.returnValue(120.26),
    };
    const flow = new BrewFlow();
    flow.realtimeFlow.push({ flow_value: 2.456 } as never);
    flow.realtimeFlowSecond.push({ flow_value: 1.234 } as never);
    flow.waterFlow.push({ value: 1 } as never, { value: 2 } as never);
    graph = Object.assign(Object.create(BrewBrewingGraphComponent.prototype), {
      formText: new CoveredText(),
      baristamode: false,
      ...recorderWith(flow),
      data: { grind_weight: 18 },
      uiHelper: {
        toFixedIfNecessary: (value: number, digits: number) =>
          +Number(value).toFixed(digits),
      },
      bleManager: { getScale: () => scale },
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

    graph.setActualSmartSecondInformation();

    expect(text('smartScaleSecondWeightEl')).toBe('120.3 g');
    expect(text('smartScaleWeightSecondPerSecondEl')).toBe('1.23 g/s');
  });

  it('shows 0 when no scale is connected', () => {
    create({ bleManager: { getScale: () => null } });

    graph.setActualSmartSecondInformation();

    expect(text('smartScaleSecondWeightEl')).toBe('0 g');
  });
});
