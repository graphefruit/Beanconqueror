import {
  SANREMO_STARTED_SLOT_MS,
  sanremoResendRoute,
  sanremoShotReference,
  sanremoStopFrame,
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

  it('stops a YOUmod from Power rev 156 over the Wi-Fi, an older or unknown one with cmd 3, the standard firmware with key 220', () => {
    for (const reference of [
      { kind: 'program', program: 1 },
      { kind: 'slot', slot: 12 },
      { kind: 'unknown' },
    ] as const) {
      expect(
        sanremoStopRoute({ youmodDetected: true, wifiStop: true, reference }),
      )
        .withContext(reference.kind)
        .toBe('youmodWsStop');
      // Rev below 156 or not reported yet (the tags pause during a shot).
      expect(
        sanremoStopRoute({ youmodDetected: true, wifiStop: false, reference }),
      )
        .withContext(reference.kind)
        .toBe('youmodStop');
    }
    expect(
      sanremoStopRoute({
        youmodDetected: false,
        wifiStop: false,
        reference: { kind: 'program', program: 1 },
      }),
    ).toBe('key220');
    // Key 220 without value toggles a program and could start P1 for a slot
    // shot; keyTea needs the detection, as on the standard firmware it is the tea dose.
    expect(
      sanremoStopRoute({
        youmodDetected: false,
        wifiStop: false,
        reference: { kind: 'slot', slot: 12 },
      }),
    ).toBe('youmodStop');
    expect(
      sanremoStopRoute({
        youmodDetected: false,
        wifiStop: false,
        reference: { kind: 'unknown' },
      }),
    ).toBe('key220');
  });

  it('sends 245 as the second stop after the Wi-Fi stop, the same route otherwise', () => {
    expect(sanremoResendRoute('youmodWsStop')).toBe('youmodWeightStop');
    expect(sanremoResendRoute('youmodStop')).toBe('youmodStop');
    expect(sanremoResendRoute('key220')).toBe('key220');
  });

  it('stops over the socket with value 0 and the running program, P1 when none is reported', () => {
    for (const groupStatus of [1, 2, 3, 4]) {
      expect(sanremoStopFrame(groupStatus)).toEqual({
        key: 220,
        id: groupStatus,
        value: 0,
      });
    }
    for (const groupStatus of [0, 5, 6, -1, NaN]) {
      expect(sanremoStopFrame(groupStatus))
        .withContext(String(groupStatus))
        .toEqual({ key: 220, id: 1, value: 0 });
    }
  });
});
