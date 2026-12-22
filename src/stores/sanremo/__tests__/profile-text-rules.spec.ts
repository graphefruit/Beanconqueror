import de from '../../../assets/i18n/de.json';
import en from '../../../assets/i18n/en.json';
import { SanremoProfileStage } from '../profile-codec';
import {
  curveOf,
  fieldText,
  libraryLine,
  occupantText,
  overwriteText,
  profileLine,
  profileMode,
  slotName,
  SrText,
  srTextKeys,
  stageLine,
  stageTitle,
} from '../profile-text-rules';
import { sanremoTestProfile } from './sanremo-test-profiles';

/** The German text, as the concept shows it. */
function german(text: SrText): string {
  let out = (de as unknown as Record<string, string>)[text.key];
  for (const [name, value] of Object.entries(text.params ?? {})) {
    out = out.replace(
      `{{${name}}}`,
      typeof value === 'object' ? german(value) : String(value),
    );
  }
  return out;
}

const parts = (texts: readonly SrText[]) => texts.map(german).join(' · ');

function stage(values: Partial<SanremoProfileStage>): SanremoProfileStage {
  return {
    mode: 0,
    shape: 0,
    target: 90,
    ramp: 0,
    limit: 0,
    exits: [
      { kind: 0, raw: 0 },
      { kind: 0, raw: 0 },
      { kind: 0, raw: 0 },
    ],
    opt8: 0,
    opt16: 0,
    ...values,
  };
}

describe('Sanremo profile texts of the screens', () => {
  it('names a stage as the editor shows it and as a screen reader says it', () => {
    const flow = stage({
      mode: 1,
      target: 20,
      exits: [
        { kind: 3, raw: 40 },
        { kind: 1, raw: 100 },
        { kind: 0, raw: 0 },
      ],
    });

    expect(german(stageTitle(flow, 0, 'de').shown)).toBe('1 · Fluss 2,0 ml/s');
    expect(german(stageTitle(flow, 0, 'de').said)).toBe(
      'Stufe 1, Fluss 2,0 ml/s',
    );
    expect(parts(stageLine(flow, 0, false, 'de'))).toBe(
      'bis 4,0 bar oder 10 s',
    );
  });

  it('describes soaking, ramp, limit, temperature and the end', () => {
    expect(
      parts(
        stageLine(
          stage({ mode: 1, target: 0, exits: [{ kind: 1, raw: 80 }] }),
          1,
          false,
          'de',
        ),
      ),
    ).toBe('Quellen · bis 8 s');
    expect(
      parts(
        stageLine(
          stage({
            shape: 1,
            ramp: 40,
            limit: 30,
            exits: [{ kind: 9, raw: 360 }],
          }),
          2,
          false,
          'de',
        ),
      ),
    ).toBe('linear 4 s · höchstens 3,0 ml/s · bis 36 g');
    expect(
      parts(
        stageLine(stage({ shape: 1, ramp: 100, opt16: 920 }), 3, true, 'de'),
      ),
    ).toBe('linear 10 s · 92,0 °C · bis Stoppvolumen');
    expect(
      german(stageTitle(stage({ mode: 2, target: 400 }), 1, 'de').shown),
    ).toBe('2 · Leistung 40 %');
  });

  it('describes a pulse stage and a steady pressure', () => {
    const pulse = stage({
      mode: 3,
      target: 40,
      ramp: 0,
      shape: 11,
      exits: [{ kind: 10, raw: 12 }],
    });

    expect(german(stageTitle(pulse, 2, 'de').shown)).toBe('3 · Puls 4,0 ml/s');
    expect(parts(stageLine(pulse, 2, false, 'de'))).toBe(
      '3 s Wasser, 5,5 s Pause · höchstens 0,3 bar · bis 1,2 s gleicher Druck',
    );
  });

  it('tells flow and pressure profiles apart', () => {
    const profile = sanremoTestProfile();
    expect(profileMode({ ...profile, stages: [stage({ mode: 3 })] })).toBe(
      'FLOW',
    );
    expect(profileMode(profile)).toBe('FLOW');
    expect(profileMode({ ...profile, stages: [profile.stages[0]] })).toBe(
      'PRESSURE',
    );
  });

  it('sums a profile up with its place on the machine', () => {
    const profile = sanremoTestProfile();

    expect(
      parts(profileLine(profile, [{ slot: 0, changed: false }], true)),
    ).toBe('2 Stufen · Fluss · auf P1');
    expect(
      parts(profileLine(profile, [{ slot: 11, changed: true }], true)),
    ).toBe('2 Stufen · Fluss · auf Platz 12 · seit dem Laden geändert');
    expect(parts(profileLine(profile, [], true))).toBe(
      '2 Stufen · Fluss · nicht auf der Maschine',
    );
    expect(parts(profileLine(profile, [], false))).toBe('2 Stufen · Fluss');
  });

  it('marks a shipped profile whose ceiling was lowered', () => {
    expect(
      parts(
        libraryLine(
          {
            tag: 'Med-Dark | Lever | 1:2.5',
            profile: sanremoTestProfile(),
            ceilingLowered: true,
            originalCeiling: 100,
          },
          'de',
        ),
      ),
    ).toBe(
      'Med-Dark · Lever · 1:2,5 · 2 Stufen · Druckdecke 10 bar, gespeichert 9 bar',
    );
  });

  it('shows the profile values with their notes', () => {
    const profile = sanremoTestProfile();
    expect(german(fieldText(profile, 'pmax', 'de'))).toBe(
      '9,0 bar · höchstens 9 bar',
    );
    expect(german(fieldText(profile, 'finalWeight', 'de'))).toBe(
      '36,0 g · braucht eine Waage an der Maschine',
    );
    expect(german(fieldText(profile, 'maxTime', 'de'))).toBe('120 s');
    expect(
      german(fieldText({ ...profile, maxVolume: 0 }, 'maxVolume', 'de')),
    ).toBe('aus');
  });

  it('names a slot by its key and says what lies there', () => {
    expect(german(slotName(0))).toBe('P1 · Platz 1');
    expect(german(slotName(12))).toBe('Platz 13');
    expect(
      german(occupantText({ kind: 'builtin', name: 'Damian LRv3' }, 'p', 'd')),
    ).toBe('dort jetzt: Damian LRv3, eingebaut');
    expect(
      german(
        occupantText(
          { kind: 'sent', name: 'Blooming', at: 1, profile: 'p', data: 'x' },
          'p',
          'd',
        ),
      ),
    ).toBe('dort jetzt: Blooming, älterer Stand');
    expect(
      german(occupantText({ kind: 'unknown', name: null, at: null }, 'p', 'd')),
    ).toBe('dort jetzt: nicht bekannt');
  });

  it('asks with name and date before a slot is overwritten', () => {
    const at = new Date(2026, 11, 3).getTime();
    expect(
      german(
        overwriteText(
          { kind: 'sent', name: 'Blooming 18 g', at, profile: 'p', data: 'x' },
          0,
          'de',
        ),
      ),
    ).toBe(
      'Laut BeanConqueror liegt auf P1 (Platz 1) „Blooming 18 g“ vom 3. Dez. Die Maschine kann es nicht zurückgeben; in BeanConqueror bleibt es erhalten. Bitte nicht brühen, bis das Laden fertig ist.',
    );
    expect(
      german(overwriteText({ kind: 'builtin', name: 'PSPH' }, 1, 'de')),
    ).toContain('„PSPH“');
  });

  it('draws the preview on axes of 0–9 bar and 0–8 ml/s and describes it', () => {
    const curve = curveOf(sanremoTestProfile(), 300, 120, 'de');

    expect(curve.pressure).toMatch(/^M0\.0 120\.0 L/);
    expect(curve.flow).toMatch(/^M0\.0 /);
    for (const y of curve.pressure.match(/ (-?[\d.]+)(?= L|$)/g) ?? []) {
      expect(Number(y)).toBeGreaterThanOrEqual(0);
    }
    expect(german(curve.legendFlow)).toMatch(/^Fluss 0–8 ml\/s · 0–\d+ s$/);
    expect(german(curve.said)).toMatch(
      /^Vorschau: Druck bis [\d,]+ bar, Fluss bis [\d,]+ ml\/s, Ende nach \d+ Sekunden$/,
    );
    expect(
      curveOf({ ...sanremoTestProfile(), stages: [] }, 300, 120, 'de').pressure,
    ).toBe('');
  });

  it('has an English and a German text for every key it uses', () => {
    for (const key of srTextKeys()) {
      expect(typeof (en as unknown as Record<string, unknown>)[key])
        .withContext(key)
        .toBe('string');
      expect(typeof (de as unknown as Record<string, unknown>)[key])
        .withContext(key)
        .toBe('string');
    }
  });
});
