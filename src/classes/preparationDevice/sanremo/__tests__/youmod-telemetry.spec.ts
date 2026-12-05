import {
  decodeYoumodTag,
  noteYoumodFrame,
  readKeyTea,
  YOUMOD_NOT_SEEN,
} from '../youmod-telemetry';

describe('YOUmod telemetry in doses.keyTea', () => {
  it('reads group temperature and energy mode from the three tag ranges', () => {
    expect(decodeYoumodTag(10935)).toEqual({
      kind: 'group',
      celsius: 93.5,
      eco: 'ready',
    });
    expect(decodeYoumodTag(10000)).toEqual({
      kind: 'group',
      celsius: 0,
      eco: 'ready',
    });
    expect(decodeYoumodTag(13500)).toEqual({
      kind: 'group',
      celsius: 150,
      eco: 'lowReady',
    });
    expect(decodeYoumodTag(14850)).toEqual({
      kind: 'group',
      celsius: 85,
      eco: 'coffeeEco',
    });
  });

  it('reads the USB state', () => {
    // Host 2 (bits 7–5), not busy, stick 1.
    expect(decodeYoumodTag(16000 + 0b01000001)).toEqual({
      kind: 'usb',
      host: 2,
      busy: false,
      stick: 1,
      ready: true,
    });
    expect(decodeYoumodTag(16000 + 0b01010001)).toEqual(
      jasmine.objectContaining({ busy: true, ready: false }),
    );
  });

  it('reads the pro mode values', () => {
    expect(decodeYoumodTag(20036)).toEqual({ kind: 'proDose', halfGrams: 36 });
    expect(decodeYoumodTag(22005)).toEqual({ kind: 'proFlags', flags: 5 });
    expect(decodeYoumodTag(24360)).toEqual({
      kind: 'proOutput',
      tenthGrams: 360,
    });
    expect(decodeYoumodTag(26012)).toEqual({ kind: 'proLoss', ml: 12 });
    expect(decodeYoumodTag(28000)).toEqual({ kind: 'proVolume', ml: 0 });
  });

  it('reads the profile order and the hidden profiles', () => {
    expect(decodeYoumodTag(30000 + 3 * 32 + 11)).toEqual({
      kind: 'order',
      position: 3,
      selection: 11,
    });
    expect(decodeYoumodTag(30000 + 28)).toBeNull();
    expect(decodeYoumodTag(30000 + 28 * 32)).toBeNull();
    expect(decodeYoumodTag(31000 + 2 * 128 + 0b101)).toEqual({
      kind: 'hidden',
      block: 2,
      bits: 0b101,
    });
    expect(decodeYoumodTag(31000 + 4 * 128)).toBeNull();
  });

  it('ignores standard values, echoes of writes and anything else', () => {
    for (const value of [
      0, 1, 195, 250, 65535, 9999, 11501, 15501, 16256, 29999, 31512,
    ]) {
      expect(decodeYoumodTag(value)).withContext(String(value)).toBeNull();
    }
    expect(decodeYoumodTag(10935.5)).toBeNull();
    expect(decodeYoumodTag('10935')).toBeNull();
    expect(decodeYoumodTag(undefined)).toBeNull();
  });

  it('finds keyTea in a frame without trusting its shape', () => {
    expect(readKeyTea({ status: 1, doses: { keyTea: 10935 } })).toBe(10935);
    expect(
      readKeyTea({ status: 1, doses: { keyTea: '10935' } }),
    ).toBeUndefined();
    expect(readKeyTea({ status: 1, doses: null })).toBeUndefined();
    expect(readKeyTea({ status: 1 })).toBeUndefined();
    expect(readKeyTea(null)).toBeUndefined();
  });

  it('detects the custom firmware at the first group temperature and keeps it for the connection', () => {
    let state = YOUMOD_NOT_SEEN;
    expect(state.detected).toBeFalse();

    state = noteYoumodFrame(state, { doses: { keyTea: 16065 } });
    expect(state.detected).toBeFalse();

    state = noteYoumodFrame(state, { doses: { keyTea: 12850 } });
    expect(state).toEqual({
      detected: true,
      groupCelsius: 85,
      eco: 'lowReady',
    });

    // During a shot and an upload the tags pause; the detection stays.
    const brewing = noteYoumodFrame(state, { doses: { keyTea: 0 } });
    expect(brewing).toBe(state);
  });

  it('leaves the state alone for a frame without a temperature tag', () => {
    const state = noteYoumodFrame(YOUMOD_NOT_SEEN, { doses: { keyTea: 195 } });

    expect(state).toBe(YOUMOD_NOT_SEEN);
  });
});
