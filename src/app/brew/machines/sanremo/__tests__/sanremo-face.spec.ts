import german from '../../../../../assets/i18n/de.json';
import english from '../../../../../assets/i18n/en.json';
import { SanremoYOUParams } from '../../../../../classes/preparationDevice/sanremo/sanremoYOUDevice';
import { SanremoYOUMode } from '../../../../../enums/preparationDevice/sanremo/sanremoYOUMode';
import { sentenceText } from '../../../../../interfaces/i18n/sentence';
import type { ISanremoYOUParams } from '../../../../../interfaces/preparationDevices/sanremoYOU/iSanremoYOUParams';
import { fileTranslator } from '../../../../../test-utils/translator';
import type { MachineFacts } from '../../machine-face';
import { SANREMO_FACE } from '../sanremo-face';

const EN = { t: fileTranslator(english), language: 'en' };
const DE = { t: fileTranslator(german), language: 'de' };
const { LISTENING, MANUAL_CONTROLLING, SLOT_CONTROLLING } = SanremoYOUMode;
const { PROFILE_P1_CONTROLLING: P1, PROFILE_P3_CONTROLLING: P3 } =
  SanremoYOUMode;
/** Those of YOUmod whose profile the app knows. */
const PLACES = new Map([[12, 'Gentle & Sweet']]);

function chosen(
  selectedMode: SanremoYOUMode,
  rest: Partial<ISanremoYOUParams> = {},
): ISanremoYOUParams {
  return { ...new SanremoYOUParams(), selectedMode, stopAtWeight: 36, ...rest };
}
function facts(changes: Partial<MachineFacts> = {}): MachineFacts {
  return {
    method: 'lever',
    connected: true,
    phase: 'before',
    isGone: false,
    isWeighed: true,
    hasFirstDrip: true,
    ...changes,
  };
}

describe('the row of a Sanremo YOU', () => {
  function row(
    params: ISanremoYOUParams,
    changes: Partial<MachineFacts> = {},
    words = DE,
  ): string[] {
    const line = SANREMO_FACE.line?.(params, facts(changes), words);
    return line ? [line.title, line.below].map(sentenceText) : [];
  }

  it('says which program the app starts, and at which weight it stops', () => {
    expect(row(chosen(P1))).toEqual([
      'Steuern · P1',
      'Die App stoppt bei 36 g',
    ]);
    expect(row(chosen(MANUAL_CONTROLLING), {}, EN)).toEqual([
      'Control · Manual',
      'The app stops at 36 g',
    ]);
  });

  it('says what the shot does where the app does not stop it', () => {
    const none = { stopAtWeight: 0 };
    expect(row(chosen(P3, none))[1]).toBe('Das Programm läuft durch');
    expect(row(chosen(P3), { isWeighed: false })[1]).toBe(
      'Das Programm läuft durch',
    );
    expect(row(chosen(MANUAL_CONTROLLING, none))[1]).toBe(
      'Du stoppst von Hand',
    );
    expect(row(chosen(SLOT_CONTROLLING, { ...none, slot: 12 }))[1]).toBe(
      'Das Profil läuft durch',
    );
  });

  it('names a place with the profile on it, as far as the app knows that', () => {
    const title = (slot: number | undefined, names?: MachineFacts['names']) =>
      row(chosen(SLOT_CONTROLLING, { slot }), { names })[0];

    expect(title(12, PLACES)).toBe('Steuern · Platz 12 · Gentle & Sweet');
    expect(title(14, PLACES)).toBe('Steuern · Platz 14');
    expect(title(12)).toBe('Steuern · Platz 12');
    expect(title(undefined, PLACES)).toBe('Steuern · Platz');
  });

  it('says that it is only recorded', () => {
    expect(row(chosen(LISTENING))).toEqual([
      'Nur aufzeichnen',
      'Start und Stopp an der Maschine',
    ]);
  });

  it('says afterwards how the shot was made', () => {
    const phase = 'done';
    expect(row(chosen(P1), { phase, isWeighed: false })).toEqual([
      'Steuern · P1',
      'Stopp bei 36 g',
    ]);
    expect(row(chosen(P1, { stopAtWeight: 0 }), { phase })[1]).toBe(
      'ohne Stopp bei Gewicht',
    );
  });

  it('stops at no weight that is no number', () => {
    const stopAtWeight = '' as unknown as number;
    expect(row(chosen(P1, { stopAtWeight }))[1]).toBe(
      'Das Programm läuft durch',
    );
  });
});

describe('the start of a Sanremo YOU', () => {
  const program = (params: ISanremoYOUParams) =>
    SANREMO_FACE.program?.(params, facts({ names: PLACES }), DE);
  const start = (params: ISanremoYOUParams) => {
    const label = SANREMO_FACE.startWord?.(params, facts({ names: PLACES }));
    return (
      label &&
      [label.key, label.spokenKey].map((key) => DE.t(key, label.params))
    );
  };

  it('is named with its program, in the title of the live view as on its key', () => {
    expect(program(chosen(P1))).toBe('P1');
    expect(start(chosen(P1))).toEqual(['Start P1', 'Start, P1']);
    expect(program(chosen(MANUAL_CONTROLLING))).toBe('Manuell');
    expect(start(chosen(MANUAL_CONTROLLING))).toEqual([
      'Start manuell',
      'Start, manuell',
    ]);
  });

  it('is named with the number of a place, and said with its profile', () => {
    const place = chosen(SLOT_CONTROLLING, { slot: 12 });

    expect(program(place)).toBe('Platz 12');
    expect(start(place)).toEqual([
      'Start Platz 12',
      'Start, Platz 12, Gentle & Sweet',
    ]);
  });

  it('is none of the app where that only records', () => {
    expect(program(chosen(LISTENING))).toBeUndefined();
    expect(start(chosen(LISTENING))).toBeUndefined();
  });
});

describe('what is chosen at a Sanremo YOU, to read', () => {
  const read = (
    params: ISanremoYOUParams,
    changes: Partial<MachineFacts> = {},
  ) =>
    SANREMO_FACE.parts?.(params, facts(changes), DE).map(
      ({ name, value }) => `${name}: ${sentenceText(value)}`,
    );

  it('is mode, program and weight', () => {
    expect(read(chosen(P1), { connected: false })).toEqual([
      'Modus: Steuern',
      'Programm: P1',
      'Stopp bei Gewicht: 36 g',
    ]);
  });

  it('says of the program that it runs', () => {
    expect(read(chosen(P1), { phase: 'running' })?.[1]).toBe(
      'Programm: P1 · läuft',
    );
    expect(
      read(chosen(SLOT_CONTROLLING, { slot: 12 }), {
        phase: 'running',
        names: PLACES,
      })?.[1],
    ).toBe('Programm: Platz 12 · Gentle & Sweet · läuft');
  });

  it('is who starts and stops where the app only records', () => {
    expect(read(chosen(LISTENING))).toEqual([
      'Modus: Nur aufzeichnen',
      'Start und Stopp: an der Maschine',
    ]);
  });
});
