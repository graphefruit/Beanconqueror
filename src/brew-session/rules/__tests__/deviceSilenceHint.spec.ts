import { deviceSilenceHint, DeviceSilenceState } from '../deviceSilenceHint';

describe('deviceSilenceHint', () => {
  const silentScale: DeviceSilenceState = {
    device: 'scale',
    sendsOnlyOnChange: false,
    timerRunning: false,
  };

  it('tells to turn a silent scale off and on again', () => {
    expect(deviceSilenceHint(silentScale)).toBe('DEVICE_SILENCE_HINT.SCALE');
  });

  it('asks to load a scale that sends only on a change', () => {
    expect(deviceSilenceHint({ ...silentScale, sendsOnlyOnChange: true })).toBe(
      'DEVICE_SILENCE_HINT.SCALE_ON_CHANGE',
    );
  });

  it('tells to turn a silent pressure sensor off and on again', () => {
    expect(deviceSilenceHint({ ...silentScale, device: 'pressure' })).toBe(
      'DEVICE_SILENCE_HINT.PRESSURE',
    );
  });

  it('says nothing while the brew runs', () => {
    expect(
      deviceSilenceHint({ ...silentScale, timerRunning: true }),
    ).toBeNull();
    expect(
      deviceSilenceHint({
        device: 'pressure',
        sendsOnlyOnChange: false,
        timerRunning: true,
      }),
    ).toBeNull();
  });

  it('says it in the brew, too, of a scale that came back into it', () => {
    const cameBack = { ...silentScale, timerRunning: true, cameBack: true };
    expect(deviceSilenceHint(cameBack)).toBe('DEVICE_SILENCE_HINT.SCALE');
    expect(deviceSilenceHint({ ...cameBack, sendsOnlyOnChange: true })).toBe(
      'DEVICE_SILENCE_HINT.SCALE_ON_CHANGE',
    );
  });
});
