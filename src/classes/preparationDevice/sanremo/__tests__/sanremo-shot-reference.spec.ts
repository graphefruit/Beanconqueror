import {
  SANREMO_STARTED_SLOT_MS,
  sanremoResendRoute,
  sanremoShotReference,
  sanremoStopRoute,
} from '../sanremo-shot-reference';

const START = 1_000_000;

describe('Reference of a Sanremo shot', () => {
  it('takes a slot BeanConqueror started within 6 s, whatever the machine reports', () => {
    expect(SANREMO_STARTED_SLOT_MS).toBe(6000);
    for (const groupStatus of [0, 1, 3, 5, 6]) {
      expect(
        sanremoShotReference({
          startedSlot: { slot: 12, at: START },
          groupStatus,
          shotSeenAt: START + 6000,
        }),
      )
        .withContext(String(groupStatus))
        .toEqual({ kind: 'slot', slot: 12 });
    }
  });

  it('falls back to the program the machine reports once the slot start is older', () => {
    expect(
      sanremoShotReference({
        startedSlot: { slot: 12, at: START },
        groupStatus: 2,
        shotSeenAt: START + 6001,
      }),
    ).toEqual({ kind: 'program', program: 2 });
    expect(sanremoShotReference({ groupStatus: 4, shotSeenAt: START })).toEqual(
      { kind: 'program', program: 4 },
    );
  });

  it('does not take a slot started after the shot began', () => {
    expect(
      sanremoShotReference({
        startedSlot: { slot: 3, at: START + 10 },
        groupStatus: 1,
        shotSeenAt: START,
      }),
    ).toEqual({ kind: 'program', program: 1 });
  });

  it('knows no reference for rinsing, the paddle or nothing', () => {
    for (const groupStatus of [0, 5, 6, 7, -1, NaN]) {
      expect(sanremoShotReference({ groupStatus, shotSeenAt: START }))
        .withContext(String(groupStatus))
        .toEqual({ kind: 'unknown' });
    }
  });

  it('stops with 245 on the custom firmware and with key 220 otherwise', () => {
    expect(
      sanremoStopRoute({
        youmodDetected: true,
        weightStopIgnored: false,
        reference: { kind: 'program', program: 1 },
      }),
    ).toBe('youmodWeightStop');
    expect(
      sanremoStopRoute({
        youmodDetected: true,
        weightStopIgnored: false,
        reference: { kind: 'slot', slot: 12 },
      }),
    ).toBe('youmodWeightStop');
    expect(
      sanremoStopRoute({
        youmodDetected: false,
        weightStopIgnored: false,
        reference: { kind: 'program', program: 1 },
      }),
    ).toBe('key220');
    // Key 220 toggles a program and could start P1 for a slot shot; 245 needs
    // the detection, as on the standard firmware keyTea is the tea dose.
    expect(
      sanremoStopRoute({
        youmodDetected: false,
        weightStopIgnored: false,
        reference: { kind: 'slot', slot: 12 },
      }),
    ).toBe('youmodStop');
    expect(
      sanremoStopRoute({
        youmodDetected: false,
        weightStopIgnored: false,
        reference: { kind: 'unknown' },
      }),
    ).toBe('key220');
  });

  it('stops a YOUmod that ignored 245 with cmd 3 from then on', () => {
    for (const reference of [
      { kind: 'program', program: 1 },
      { kind: 'slot', slot: 12 },
      { kind: 'unknown' },
    ] as const) {
      expect(
        sanremoStopRoute({
          youmodDetected: true,
          weightStopIgnored: true,
          reference,
        }),
      )
        .withContext(reference.kind)
        .toBe('youmodStop');
    }
  });

  it('falls back to cmd 3 for the second stop, as an older YOUmod knows no 245', () => {
    expect(sanremoResendRoute('youmodWeightStop')).toBe('youmodStop');
    expect(sanremoResendRoute('youmodStop')).toBe('youmodStop');
    expect(sanremoResendRoute('key220')).toBe('key220');
  });
});
