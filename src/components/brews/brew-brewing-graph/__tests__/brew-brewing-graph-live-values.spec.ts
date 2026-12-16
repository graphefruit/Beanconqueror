import { BrewFlow } from '../../../../classes/brew/brewFlow';
import { BrewBrewingGraphComponent } from '../brew-brewing-graph.component';
import { CoveredText } from '../covered-text';

describe('BrewBrewingGraphComponent live values of the scale', () => {
  let graph: BrewBrewingGraphComponent;
  let flowGraph: { next: jasmine.Spy };
  let scale: { getWeight: jasmine.Spy; getSecondWeight: jasmine.Spy };
  const el = (): { nativeElement: HTMLElement } => ({
    nativeElement: document.createElement('span'),
  });

  function create(fields: Record<string, unknown> = {}): void {
    flowGraph = { next: jasmine.createSpy('next') };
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
      flow_profile_raw: flow,
      data: { grind_weight: 18 },
      uiHelper: {
        toFixedIfNecessary: (value: number, digits: number) =>
          +Number(value).toFixed(digits),
      },
      bleManager: { getScale: () => scale },
      brewComponent: {
        maximizeFlowGraphIsShown: false,
        brewFlowGraphSubject: flowGraph,
      },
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
    expect(flowGraph.next).not.toHaveBeenCalled();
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

  it('hands the values to the maximized graph while it is shown', () => {
    create();
    (
      graph.brewComponent as unknown as { maximizeFlowGraphIsShown: boolean }
    ).maximizeFlowGraphIsShown = true;

    graph.setActualSmartInformation();

    expect(flowGraph.next).toHaveBeenCalledOnceWith({
      scaleWeight: 36,
      smoothedWeight: 2.46,
      avgFlow: 1.5,
    });
  });

  it('writes nothing in the plain barista mode', () => {
    create({ baristamode: true, showAdvancedBarista: false });

    graph.setActualSmartInformation();

    expect(text('smartScaleWeightEl')).toBe('');
  });

  it('writes nothing while a full-screen view covers the form', () => {
    create();
    (graph as unknown as { formText: CoveredText }).formText.setCovered(true);

    graph.setActualSmartInformation();

    expect(text('smartScaleWeightEl')).toBe('');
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
