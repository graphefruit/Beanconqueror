import { FlowSeriesBuffer } from '../flow-series-buffer';
import {
  describeCursor,
  describeFlowGraph,
  describeMarks,
} from '../graph-text-alternative';
import type { SeriesDef } from '../series-def';

const TEXTS: Record<string, string> = {
  'A11Y.CHART_RANGE_OTHER':
    '{{count}} values from {{first}} to {{last}}, highest {{max}} ({{maxLabel}}), lowest {{min}} ({{minLabel}})',
  'A11Y.CHART_NO_DATA': 'No data',
  'A11Y.GRAPH_MARKS': 'Marked: {{marks}}.',
  'A11Y.GRAPH_MARK_AT': '{{name}} at {{time}}',
  'A11Y.GRAPH_MARK_RANGE': '{{name}} from {{from}} to {{to}}',
  'A11Y.GRAPH_MARK_STOP_AT_WEIGHT':
    'Stop at weight {{weight}} grams, dashed line',
};

function t(key: string, params: Record<string, string> = {}): string {
  return (TEXTS[key] ?? key).replace(/{{(\w+)}}/g, (_, name) => params[name]);
}

function def(id: SeriesDef['id'], label: string, unit: string): SeriesDef {
  return {
    id,
    kind: 'live',
    label,
    unit,
    axisId: 'weight',
    colour: { light: '#000000', dark: '#ffffff' },
  };
}

describe('describeFlowGraph', () => {
  it('reads out a short series value by value at m:ss', () => {
    const buffer = new FlowSeriesBuffer();
    buffer.append('pressure', 0, 1);
    buffer.append('pressure', 61, 9.25);

    expect(
      describeFlowGraph(
        'Flow profile graph',
        buffer,
        [def('pressure', 'Pressure', 'bar'), def('weight', 'Weight', 'g')],
        'en',
        t,
      ),
    ).toBe('Flow profile graph. Pressure (bar): 0:00 1, 1:01 9.25');
  });

  it('sums up a long series with its range', () => {
    const buffer = new FlowSeriesBuffer();
    for (let i = 0; i <= 300; i++) {
      buffer.append('weight', i / 10, i / 10);
    }

    expect(
      describeFlowGraph(
        'Graph',
        buffer,
        [def('weight', 'Weight', '')],
        'de',
        t,
      ),
    ).toBe(
      'Graph. Weight: 301 values from 0:00 to 0:30, highest 30 (0:30), lowest 0 (0:00)',
    );
  });

  it('ends the values with a full stop before the marks', () => {
    const buffer = new FlowSeriesBuffer();
    for (let i = 0; i <= 300; i++) {
      buffer.append('weight', i / 10, 19.2 + i / 10);
    }
    const drip = {
      id: 'firstDrip' as const,
      kind: 'vline' as const,
      t: 1,
      label: 'First drip',
    };

    expect(
      describeFlowGraph(
        'Graph',
        buffer,
        [def('weight', 'Weight', 'g')],
        'de',
        t,
        [drip],
      ),
    ).toBe(
      'Graph. Weight (g): 301 values from 0:00 to 0:30, highest 49,2 (0:30), lowest 19,2 (0:00). Marked: First drip at 0:01.',
    );
    expect(
      describeFlowGraph('Graph', new FlowSeriesBuffer(), [], 'en', t, [drip]),
    ).toBe('Graph. No data. Marked: First drip at 0:01.');
  });

  it('says that there is no data', () => {
    expect(
      describeFlowGraph('Graph', new FlowSeriesBuffer(), [], 'en', t),
    ).toBe('Graph. No data');
  });
});

describe('describeCursor', () => {
  function buffer(): FlowSeriesBuffer {
    const b = new FlowSeriesBuffer();
    b.append('weight', 0, 0);
    b.append('weight', 10, 20.04);
    b.append('weight', 12, 31.26);
    b.append('pressure', 11.9, 8.95);
    b.append('custom:ph', 0, 6.5);
    return b;
  }

  it('says the time and the nearest value of each live series with its unit', () => {
    expect(
      describeCursor(
        11.5,
        buffer(),
        [
          def('weight', 'Weight', 'g'),
          def('pressure', 'Pressure', 'bar'),
          def('custom:ph', 'pH', ''),
        ],
        'en',
      ),
    ).toBe('11.5 s, Weight: 31.3 g, Pressure: 9.0 bar, pH: 6.5');
  });

  it('writes numbers the way the language does and leaves out references and empty series', () => {
    const reference = {
      ...def('weight', 'Weight', 'g'),
      kind: 'reference' as const,
    };
    expect(
      describeCursor(
        10,
        buffer(),
        [
          reference,
          def('weight', 'Gewicht', 'g'),
          def('temperature', 'Temperatur', '°C'),
        ],
        'de_DE',
      ),
    ).toBe('10,0 s, Gewicht: 20,0 g');
  });

  it('falls back to English numbers for an unknown language', () => {
    expect(
      describeCursor(1, new FlowSeriesBuffer(), [], 'not a language!'),
    ).toBe('1.0 s');
  });
});

describe('describeMarks', () => {
  it('names blooming, first drip and stop weight with their times', () => {
    expect(
      describeMarks(
        [
          { id: 'bloom', kind: 'range', t: 0, t2: 6.4, label: 'Pre-infusion' },
          { id: 'firstDrip', kind: 'vline', t: 7.2, label: 'First drip' },
          {
            id: 'target',
            kind: 'hline',
            y: 36,
            axisId: 'weight',
            label: 'Stop at weight 36.0 g',
          },
        ],
        'de',
        t,
      ),
    ).toBe(
      'Marked: Pre-infusion from 0:00 to 0:06, First drip at 0:07, Stop at weight 36,0 grams, dashed line.',
    );
  });

  it('says the time that stands with the name in the picture', () => {
    expect(
      describeMarks(
        [
          {
            id: 'bloom',
            kind: 'range',
            t: 0,
            t2: 4.9,
            label: 'Pre-infusion',
            figure: '0:04',
          },
          {
            id: 'firstDrip',
            kind: 'vline',
            t: 6.9,
            label: 'First drip',
            figure: '0:06',
          },
        ],
        'en',
        t,
      ),
    ).toBe('Marked: Pre-infusion from 0:00 to 0:04, First drip at 0:06.');
  });

  it('says nothing without marks', () => {
    expect(describeMarks([], 'en', t)).toBe('');
  });
});
