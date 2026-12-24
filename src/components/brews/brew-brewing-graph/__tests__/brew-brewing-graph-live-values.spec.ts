import type { BrewReading } from '../../../../brew-session/brew-session';
import { BrewBrewingGraphComponent } from '../brew-brewing-graph.component';
import { CoveredText } from '../covered-text';

/** Which values a brew has, and when they come, is in the specs of ReadingPath and of whole brews. */
describe('BrewBrewingGraphComponent live values of the scale', () => {
  let graph: BrewBrewingGraphComponent;
  const el = (): { nativeElement: HTMLElement } => ({
    nativeElement: document.createElement('span'),
  });
  const ESPRESSO = { weight: 36, flow: 2.46, averageFlow: 1.5 };

  function create(fields: Record<string, unknown> = {}): void {
    graph = Object.assign(Object.create(BrewBrewingGraphComponent.prototype), {
      formText: new CoveredText(),
      baristamode: false,
      data: { grind_weight: 18 },
      smartScaleWeightEl: el(),
      smartScaleWeightPerSecondEl: el(),
      smartScaleAvgFlowPerSecondEl: el(),
      smartScaleBrewRatio: el(),
      smartScaleSecondWeightEl: el(),
      smartScaleWeightSecondPerSecondEl: el(),
      ...fields,
    }) as BrewBrewingGraphComponent;
  }

  const show = (reading: Partial<BrewReading>): void =>
    (
      graph as unknown as { showReading(reading: BrewReading): void }
    ).showReading({ seconds: 12, ...reading });

  const text = (name: string): string =>
    (graph as unknown as Record<string, { nativeElement: HTMLElement }>)[name]
      .nativeElement.textContent;

  it('writes weight, flow, average flow and ratio of the scale into the form', () => {
    create();

    show(ESPRESSO);

    expect(text('smartScaleWeightEl')).toBe('36 g');
    expect(text('smartScaleWeightPerSecondEl')).toBe('2.46 g/s');
    expect(text('smartScaleAvgFlowPerSecondEl')).toBe('Ø 1.5 g/s');
    expect(text('smartScaleBrewRatio')).toBe('(1 / 2.00)');
  });

  it('leaves the ratio open without a dose or a weight', () => {
    create({ data: { grind_weight: 0 } });

    show(ESPRESSO);

    expect(text('smartScaleBrewRatio')).toBe('(1 / ?)');
  });

  it('leaves the last weight where it is while nobody sends one', () => {
    create();

    show(ESPRESSO);
    show({});

    expect(text('smartScaleWeightEl')).toBe('36 g');
    expect(text('smartScaleBrewRatio')).toBe('(1 / 2.00)');
  });

  it('writes nothing in the plain barista mode', () => {
    create({ baristamode: true, showAdvancedBarista: false });

    show(ESPRESSO);

    expect(text('smartScaleWeightEl')).toBe('');
  });

  it('writes nothing while a full-screen view covers the form', () => {
    create();
    (graph as unknown as { formText: CoveredText }).formText.setCovered(true);

    show(ESPRESSO);

    expect(text('smartScaleWeightEl')).toBe('');
  });

  it('writes the weight and flow of the second cell', () => {
    create();

    show({ secondWeight: 120.3, secondFlow: 1.23 });

    expect(text('smartScaleSecondWeightEl')).toBe('120.3 g');
    expect(text('smartScaleWeightSecondPerSecondEl')).toBe('1.23 g/s');
  });
});
