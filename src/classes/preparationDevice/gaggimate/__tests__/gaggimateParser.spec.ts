import { GaggimateParser } from '../gaggimateParser';

const SHOT_MAGIC = 0x544f4853;
const INDEX_MAGIC = 0x58444953;

/** Bit of each field in the field mask of a shot file. */
const BIT = {
  T: 0,
  TT: 1,
  CT: 2,
  TP: 3,
  CP: 4,
  FL: 5,
  TF: 6,
  PF: 7,
  VF: 8,
  V: 9,
  EV: 10,
  PR: 11,
  SI: 12,
  WP: 13,
};

interface PhaseTransition {
  sampleIndex: number;
  phaseNumber: number;
  exitReason?: number;
  name: string;
}

interface ShotFile {
  version: number;
  /** Raw values per sample, in the order of the field bits. */
  samples: number[][];
  fields: number[];
  sampleInterval?: number;
  sampleCount?: number;
  duration?: number;
  startEpoch?: number;
  profileName?: string;
  finalWeight?: number;
  /** Sample size the header states, if it shall differ from the real one. */
  statedSampleSize?: number;
  headerSize?: number;
  magic?: number;
  trailingBytes?: number;
  /** Ticks as 16-bit sample numbers also from format 6 on, as the old hardware-scale format 6 did. */
  narrowTick?: boolean;
  /** Phase transitions of the header, from format 5 on. */
  phaseTransitions?: PhaseTransition[];
  finalExitReason?: number;
  brewDelay?: number;
}

/** Header offset of the phase transitions, each 29 bytes, 12 at most. */
const TRANSITIONS = 110;
const TRANSITION_COUNT = TRANSITIONS + 12 * 29;

/** Writes a shot file (.slog) as the GaggiMate stores it. */
function shotFile(shot: ShotFile): ArrayBuffer {
  const headerSize = shot.headerSize ?? (shot.version <= 4 ? 128 : 512);
  const wideTick = shot.version >= 6 && !shot.narrowTick;
  const sampleSize = shot.fields.length * 2 + (wideTick ? 2 : 0);
  const fields = [...shot.fields].sort((a, b) => a - b);
  const buffer = new ArrayBuffer(
    headerSize + shot.samples.length * sampleSize + (shot.trailingBytes ?? 0),
  );
  const view = new DataView(buffer);
  view.setUint32(0, shot.magic ?? SHOT_MAGIC, true);
  view.setUint8(4, shot.version);
  view.setUint8(5, shot.statedSampleSize ?? sampleSize);
  view.setUint16(6, headerSize, true);
  view.setUint16(8, shot.sampleInterval ?? 250, true);
  view.setUint32(
    12,
    fields.reduce((mask, bit) => mask | (1 << bit), 0),
    true,
  );
  view.setUint32(16, shot.sampleCount ?? shot.samples.length, true);
  view.setUint32(20, shot.duration ?? 0, true);
  view.setUint32(24, shot.startEpoch ?? 1_764_000_000, true);
  new Uint8Array(buffer, 60, 48).set(
    new TextEncoder().encode(shot.profileName ?? 'Classic'),
  );
  view.setUint16(108, shot.finalWeight ?? 0, true);
  if (shot.version >= 5) {
    const transitions = shot.phaseTransitions ?? [];
    transitions.forEach((transition, i) => {
      const offset = TRANSITIONS + i * 29;
      view.setUint16(offset, transition.sampleIndex, true);
      view.setUint8(offset + 2, transition.phaseNumber);
      view.setUint8(offset + 3, transition.exitReason ?? 0);
      new Uint8Array(buffer, offset + 4, 25).set(
        new TextEncoder().encode(transition.name),
      );
    });
    view.setUint8(TRANSITION_COUNT, transitions.length);
    view.setUint8(TRANSITION_COUNT + 1, shot.finalExitReason ?? 0);
    view.setUint16(TRANSITION_COUNT + 2, shot.brewDelay ?? 0, true);
  }
  shot.samples.forEach((values, sample) => {
    let offset = headerSize + sample * sampleSize;
    values.forEach((value, i) => {
      if (wideTick && fields[i] === BIT.T) {
        view.setUint32(offset, value, true);
        offset += 4;
      } else {
        view.setInt16(offset, value, true);
        offset += 2;
      }
    });
  });
  return buffer;
}

interface IndexEntry {
  id: number;
  timestamp: number;
  volume?: number;
  rating?: number;
  flags?: number;
  profileName?: string;
  avgTemp?: number;
  maxPressure?: number;
  avgFlow?: number;
}

/** Writes the shot index (index.bin) as the GaggiMate stores it. */
function indexFile(
  entries: IndexEntry[],
  { version = 1, magic = INDEX_MAGIC, truncateBy = 0 } = {},
): ArrayBuffer {
  const buffer = new ArrayBuffer(32 + entries.length * 128 - truncateBy);
  const view = new DataView(buffer);
  view.setUint32(0, magic, true);
  view.setUint16(4, version, true);
  view.setUint16(6, 128, true);
  view.setUint32(8, entries.length, true);
  view.setUint32(12, entries.length + 1, true);
  entries.forEach((entry, i) => {
    const base = 32 + i * 128;
    if (base + 128 > buffer.byteLength) {
      return;
    }
    view.setUint32(base, entry.id, true);
    view.setUint32(base + 4, entry.timestamp, true);
    view.setUint32(base + 8, 30_000, true);
    view.setUint16(base + 12, entry.volume ?? 0, true);
    view.setUint8(base + 14, entry.rating ?? 0);
    view.setUint8(base + 15, entry.flags ?? COMPLETED);
    new Uint8Array(buffer, base + 48, 48).set(
      new TextEncoder().encode(entry.profileName ?? 'Classic'),
    );
    view.setUint16(base + 96, entry.avgTemp ?? 0, true);
    view.setUint16(base + 98, entry.maxPressure ?? 0, true);
    view.setUint16(base + 100, entry.avgFlow ?? 0, true);
  });
  return buffer;
}
const COMPLETED = 0x01;
const DELETED = 0x02;
const HAS_NOTES = 0x04;

describe('GaggiMate shot files', () => {
  const parser = new GaggimateParser();
  const timesOf = (shot: { samples: unknown[] }) =>
    (shot.samples as { t: number }[]).map((sample) => sample.t);

  describe('a shot', () => {
    const fields = [BIT.T, BIT.CT, BIT.CP, BIT.FL, BIT.VF, BIT.V];
    /** Phase of a sample when the header names no phase transition. */
    const FIRST_PHASE = {
      phaseNumber: 0,
      phaseDisplayNumber: 1,
      phaseName: 'Phase 1',
    };

    it('reads temperature, pressure and weight in tenths and flows in hundredths', () => {
      const shot = parser.parseBinaryShot(
        shotFile({
          version: 4,
          fields,
          samples: [[0, 935, 92, 250, -150, 362]],
        }),
        7,
      );

      expect(shot.samples).toEqual([
        { t: 0, ct: 93.5, cp: 9.2, fl: 2.5, vf: -1.5, v: 36.2 },
      ]);
    });

    it('takes the time of a sample from its number and the sample interval before format 6', () => {
      const shot = parser.parseBinaryShot(
        shotFile({
          version: 5,
          fields,
          sampleInterval: 250,
          samples: [
            [0, 900, 0, 0, 0, 0],
            [1, 900, 0, 0, 0, 0],
            [4, 900, 0, 0, 0, 0],
          ],
        }),
        7,
      );

      expect(timesOf(shot)).toEqual([0, 250, 1000]);
    });

    it('reads the elapsed milliseconds of a sample from format 6 on, also beyond 65 seconds', () => {
      const shot = parser.parseBinaryShot(
        shotFile({
          version: 6,
          fields,
          samples: [
            [0, 935, 92, 250, 150, 0],
            [70_123, 940, 90, 240, 160, 380],
          ],
        }),
        7,
      );

      expect(timesOf(shot)).toEqual([0, 70_123]);
      expect(shot.samples[1]).toEqual({
        t: 70_123,
        ct: 94,
        cp: 9,
        fl: 2.4,
        vf: 1.6,
        v: 38,
        ...FIRST_PHASE,
      });
    });

    it('reads a shot of format 7 with the water pumped', () => {
      const shot = parser.parseBinaryShot(
        shotFile({
          version: 7,
          fields: [BIT.T, BIT.TT, BIT.EV, BIT.WP],
          samples: [[500, 930, 12, 455]],
        }),
        7,
      );

      expect(shot.samples).toEqual([
        { t: 500, tt: 93, ev: 1.2, wp: 45.5, ...FIRST_PHASE },
      ]);
    });

    it('keeps id, version, profile and start of the shot', () => {
      const shot = parser.parseBinaryShot(
        shotFile({
          version: 6,
          fields,
          profileName: 'Café crème',
          startEpoch: 1_764_500_000,
          samples: [[0, 0, 0, 0, 0, 0]],
        }),
        42,
      );

      expect([shot.id, shot.version, shot.profile, shot.timestamp]).toEqual([
        42,
        6,
        'Café crème',
        1_764_500_000,
      ]);
    });

    it('takes the final weight of the header, else the last weight of the samples', () => {
      const samples = [[0, 0, 0, 0, 0, 362]];

      expect(
        parser.parseBinaryShot(
          shotFile({ version: 6, fields, samples, finalWeight: 401 }),
          1,
        ).volume,
      ).toBe(40.1);
      expect(
        parser.parseBinaryShot(shotFile({ version: 6, fields, samples }), 1)
          .volume,
      ).toBe(36.2);
    });

    it('takes the duration of the header for a complete shot', () => {
      const shot = parser.parseBinaryShot(
        shotFile({
          version: 6,
          fields,
          duration: 31_000,
          samples: [[30_500, 0, 0, 0, 0, 0]],
        }),
        1,
      );

      expect(shot.incomplete).toBeFalse();
      expect(shot.duration).toBe(31_000);
    });

    it('marks a shot without sample count as incomplete and takes the time of its last sample', () => {
      const shot = parser.parseBinaryShot(
        shotFile({
          version: 6,
          fields,
          duration: 31_000,
          sampleCount: 0,
          samples: [
            [0, 0, 0, 0, 0, 0],
            [12_000, 0, 0, 0, 0, 0],
          ],
        }),
        1,
      );

      expect(shot.incomplete).toBeTrue();
      expect(shot.samples.length).toBe(2);
      expect(shot.duration).toBe(12_000);
    });

    it('reads the whole samples of a cut off file and marks it incomplete', () => {
      const shot = parser.parseBinaryShot(
        shotFile({
          version: 6,
          fields,
          sampleCount: 3,
          trailingBytes: 5,
          samples: [
            [0, 0, 0, 0, 0, 0],
            [250, 0, 0, 0, 0, 0],
          ],
        }),
        1,
      );

      expect(shot.samples.length).toBe(2);
      expect(shot.incomplete).toBeTrue();
    });

    it('marks a file with a cut off sample at its end incomplete, even when the count of the header fits', () => {
      const shot = parser.parseBinaryShot(
        shotFile({
          version: 6,
          fields,
          sampleCount: 2,
          duration: 500,
          trailingBytes: 5,
          samples: [
            [0, 0, 0, 0, 0, 0],
            [250, 0, 0, 0, 0, 0],
          ],
        }),
        1,
      );

      expect(shot.samples.length).toBe(2);
      expect(shot.incomplete).toBeTrue();
    });

    it('rejects a file that is not a shot', () => {
      expect(() =>
        parser.parseBinaryShot(
          shotFile({ version: 6, fields, samples: [], magic: 0x12345678 }),
          1,
        ),
      ).toThrowError(/Bad magic/);
      expect(() => parser.parseBinaryShot(new ArrayBuffer(8), 1)).toThrowError(
        /too small/,
      );
    });

    it('rejects a header that is too short or does not fit the format', () => {
      const shortHeader = shotFile({ version: 6, fields, samples: [] }).slice(
        0,
        200,
      );
      expect(() => parser.parseBinaryShot(shortHeader, 1)).toThrowError(
        /too small for v6 header/,
      );
      expect(() =>
        parser.parseBinaryShot(
          shotFile({
            version: 6,
            fields,
            samples: Array.from({ length: 40 }, () => [0, 0, 0, 0, 0, 0]),
            headerSize: 128,
          }),
          1,
        ),
      ).toThrowError(/Header size mismatch for v6/);
    });

    it('rejects a shot whose sample size does not fit its fields', () => {
      expect(() =>
        parser.parseBinaryShot(
          shotFile({
            version: 6,
            fields,
            statedSampleSize: 12,
            samples: [[0, 0, 0, 0, 0, 0]],
          }),
          1,
        ),
      ).toThrowError(/Field mask indicates 6 fields/);
    });

    describe('of format 8, as current GaggiMate firmware writes it', () => {
      /** The fields of format 8: all but target flow, 28 bytes per sample. */
      const v8Fields = [
        BIT.T,
        BIT.TT,
        BIT.CT,
        BIT.TP,
        BIT.CP,
        BIT.FL,
        BIT.PF,
        BIT.VF,
        BIT.V,
        BIT.EV,
        BIT.PR,
        BIT.SI,
        BIT.WP,
      ];
      const v8Shot = (systemInfo: number) =>
        parser.parseBinaryShot(
          shotFile({
            version: 8,
            fields: v8Fields,
            samples: [
              [
                70_250,
                930,
                935,
                90,
                92,
                250,
                180,
                150,
                362,
                365,
                420,
                systemInfo,
                401,
              ],
            ],
          }),
          9,
        );

      it('reads the samples instead of rejecting the shot', () => {
        const shot = v8Shot(0);

        expect(shot.version).toBe(8);
        expect(shot.samples[0]).toEqual(
          jasmine.objectContaining({
            t: 70_250,
            tt: 93,
            ct: 93.5,
            tp: 9,
            cp: 9.2,
            fl: 2.5,
            pf: 1.8,
            vf: 1.5,
            v: 36.2,
            ev: 36.5,
            pr: 4.2,
            wp: 40.1,
          }),
        );
      });

      it('reads the process, the volumetric target and the active scale from the system info', () => {
        expect(v8Shot(0x01e4).samples[0].systemInfo).toEqual({
          raw: 0x01e4,
          shotStartedVolumetric: false,
          currentlyVolumetric: false,
          bluetoothScaleConnected: true,
          volumetricAvailable: false,
          extendedRecording: false,
          processIsBrew: true,
          targetIsVolumetric: true,
          phaseHasVolumetric: true,
          activeScaleConnected: true,
        });
      });

      it('takes a connected Bluetooth scale that is not the active scale as such', () => {
        const info = v8Shot(0x0004).samples[0].systemInfo;

        expect(info.bluetoothScaleConnected).toBeTrue();
        expect(info.activeScaleConnected).toBeFalse();
      });
    });

    it('takes the connected Bluetooth scale as the active scale before format 8', () => {
      const shot = parser.parseBinaryShot(
        shotFile({
          version: 7,
          fields: [BIT.T, BIT.SI],
          samples: [[0, 0x0004]],
        }),
        1,
      );

      expect(shot.samples[0].systemInfo.activeScaleConnected).toBeTrue();
    });

    describe('of the old hardware-scale format 6', () => {
      /** Fields T to SI (mask 0x1fff) with a 16-bit tick: 26 bytes per sample. */
      const legacyFields = Array.from({ length: 13 }, (_, bit) => bit);
      const legacyShot = (tick: number, systemInfo: number) =>
        parser.parseBinaryShot(
          shotFile({
            version: 6,
            narrowTick: true,
            fields: legacyFields,
            sampleInterval: 250,
            samples: [[tick, 0, 0, 0, 0, 0, 0, 0, 0, 362, 0, 0, systemInfo]],
          }),
          1,
        );

      it('reads the time of a sample from its 16-bit number and the sample interval', () => {
        const shot = legacyShot(4, 0);

        expect(timesOf(shot)).toEqual([1_000]);
        expect(shot.samples[0].v).toBe(36.2);
      });

      it('reads the active scale from its own bit instead of the Bluetooth scale', () => {
        expect(
          legacyShot(0, 0x0004).samples[0].systemInfo.activeScaleConnected,
        ).toBeFalse();
        expect(
          legacyShot(0, 0x0100).samples[0].systemInfo.activeScaleConnected,
        ).toBeTrue();
      });
    });

    describe('with phases, from format 5 on', () => {
      const phasedShot = () =>
        parser.parseBinaryShot(
          shotFile({
            version: 5,
            fields,
            phaseTransitions: [
              { sampleIndex: 0, phaseNumber: 0, name: 'Preinfusion' },
              {
                sampleIndex: 2,
                phaseNumber: 1,
                exitReason: 5,
                name: 'Extraction',
              },
            ],
            finalExitReason: 1,
            brewDelay: 350,
            samples: [0, 1, 2, 3].map((tick) => [tick, 0, 0, 0, 0, 0]),
          }),
          1,
        );

      it('names the phase of each sample', () => {
        const shot = phasedShot();

        expect(
          shot.samples.map((sample: Record<string, unknown>) => [
            sample.phaseNumber,
            sample.phaseDisplayNumber,
            sample.phaseName,
          ]),
        ).toEqual([
          [0, 1, 'Preinfusion'],
          [0, 1, 'Preinfusion'],
          [1, 2, 'Extraction'],
          [1, 2, 'Extraction'],
        ]);
      });

      it('reads the phase transitions, why the shot ended and the brew delay', () => {
        const shot = phasedShot();

        expect(shot.phaseTransitions).toEqual([
          {
            sampleIndex: 0,
            phaseNumber: 0,
            phaseName: 'Preinfusion',
            transitionReason: 0,
            transitionReasonLabel: 'Unknown',
          },
          {
            sampleIndex: 2,
            phaseNumber: 1,
            phaseName: 'Extraction',
            transitionReason: 5,
            transitionReasonLabel: 'Duration',
          },
        ]);
        expect(shot.finalExitReason).toBe(1);
        expect(shot.finalExitReasonLabel).toBe('Volumetric target');
        expect(shot.brewDelay).toBe(350);
      });

      it('names an exit reason it does not know Unknown', () => {
        const shot = parser.parseBinaryShot(
          shotFile({ version: 8, fields, finalExitReason: 42, samples: [] }),
          1,
        );

        expect(shot.finalExitReasonLabel).toBe('Unknown');
      });
    });

    it('has no phases before format 5', () => {
      const shot = parser.parseBinaryShot(
        shotFile({ version: 4, fields, samples: [[0, 0, 0, 0, 0, 0]] }),
        1,
      );

      expect(shot.phaseTransitions).toEqual([]);
      expect(shot.samples[0].phaseName).toBeUndefined();
    });
  });

  describe('the shot index', () => {
    const list = (buffer: ArrayBuffer) =>
      parser.indexToShotList(parser.parseBinaryIndex(buffer)) as Record<
        string,
        unknown
      >[];

    it('lists the shots most recent first and hides deleted ones', () => {
      const shots = list(
        indexFile([
          { id: 1, timestamp: 1_000 },
          { id: 2, timestamp: 3_000, flags: COMPLETED | DELETED },
          { id: 3, timestamp: 2_000 },
        ]),
      );

      expect(shots.map((shot) => shot.id)).toEqual(['3', '1']);
    });

    it('reads volume, rating and averages of a shot, 0 meaning not recorded', () => {
      const [rated, unrated] = list(
        indexFile([
          {
            id: 2,
            timestamp: 2_000,
            volume: 362,
            rating: 4,
            avgTemp: 931,
            maxPressure: 92,
            avgFlow: 215,
            flags: COMPLETED | HAS_NOTES,
            profileName: 'Turbo',
          },
          { id: 1, timestamp: 1_000 },
        ]),
      );

      expect(rated).toEqual(
        jasmine.objectContaining({
          id: '2',
          profile: 'Turbo',
          volume: 36.2,
          rating: 4,
          avgTemp: 93.1,
          maxPressure: 9.2,
          avgFlow: 2.15,
          hasNotes: true,
          incomplete: false,
        }),
      );
      expect(unrated).toEqual(
        jasmine.objectContaining({
          volume: null,
          rating: null,
          avgTemp: null,
          maxPressure: null,
          avgFlow: null,
          hasNotes: false,
        }),
      );
    });

    it('marks a shot that was not completed as incomplete', () => {
      const [shot] = list(indexFile([{ id: 1, timestamp: 1, flags: 0 }]));

      expect(shot.incomplete).toBeTrue();
    });

    it('lists the shots of an index of a newer version than 1', () => {
      const shots = list(indexFile([{ id: 1, timestamp: 1 }], { version: 2 }));

      expect(shots.map((shot) => shot.id)).toEqual(['1']);
    });

    it('rejects a file that is not an index or is cut off', () => {
      expect(() =>
        parser.parseBinaryIndex(
          indexFile([{ id: 1, timestamp: 1 }], { magic: SHOT_MAGIC }),
        ),
      ).toThrowError(/Invalid index magic/);
      expect(() =>
        parser.parseBinaryIndex(
          indexFile([{ id: 1, timestamp: 1 }], { truncateBy: 10 }),
        ),
      ).toThrowError(/truncated/);
      expect(() => parser.parseBinaryIndex(new ArrayBuffer(16))).toThrowError(
        /too small/,
      );
    });
  });
});
