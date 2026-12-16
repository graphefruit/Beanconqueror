import {
  DeviceHardware,
  fastDevice,
  overlayBlur,
  shouldReduceMotion,
  TAB_ICONS_ONLY_MIN_TEXT_SCALE,
  tabBarIconsOnly,
} from '../display-rules';

describe('shouldReduceMotion', () => {
  it('moves as usual when neither the system nor the app asks for less', () => {
    expect(shouldReduceMotion(false, false)).toBeFalse();
  });

  it('follows the system setting when the app setting is off', () => {
    expect(shouldReduceMotion(true, false)).toBeTrue();
  });

  it('reduces motion when only the app setting is on', () => {
    expect(shouldReduceMotion(false, true)).toBeTrue();
  });

  it('reduces motion when both ask for it', () => {
    expect(shouldReduceMotion(true, true)).toBeTrue();
  });

  it('treats settings stored before the setting existed as off', () => {
    expect(shouldReduceMotion(false, undefined)).toBeFalse();
    expect(shouldReduceMotion(true, undefined)).toBeTrue();
  });
});

describe('tabBarIconsOnly', () => {
  it('shows the labels up to a slightly larger text size', () => {
    expect(tabBarIconsOnly(0.85)).toBeFalse();
    expect(tabBarIconsOnly(1)).toBeFalse();
    // iOS's default body text is 17pt, Android's "large" step 115 %.
    expect(tabBarIconsOnly(17 / 16)).toBeFalse();
    expect(tabBarIconsOnly(1.15)).toBeFalse();
  });

  it('shows only the icons from the threshold on', () => {
    expect(tabBarIconsOnly(TAB_ICONS_ONLY_MIN_TEXT_SCALE)).toBeTrue();
    expect(tabBarIconsOnly(2)).toBeTrue();
  });
});

describe('fastDevice', () => {
  const pixel9a: DeviceHardware = {
    platform: 'android',
    osVersion: '16',
    cores: 8,
    memoryGb: 8,
  };

  it('counts a current Android phone with 8 cores and 8 GB as fast', () => {
    expect(fastDevice(pixel9a)).toBeTrue();
  });

  it('counts the Pixel 2 XL (Android 11, 4 GB) as slow', () => {
    expect(
      fastDevice({
        platform: 'android',
        osVersion: '11',
        cores: 8,
        memoryGb: 4,
      }),
    ).toBeFalse();
  });

  it('needs every Android threshold', () => {
    expect(fastDevice({ ...pixel9a, osVersion: '11.0.1' })).toBeFalse();
    expect(fastDevice({ ...pixel9a, cores: 6 })).toBeFalse();
    expect(fastDevice({ ...pixel9a, memoryGb: 4 })).toBeFalse();
  });

  it('counts an Android device as slow when the WebView hides cores or memory', () => {
    expect(fastDevice({ ...pixel9a, memoryGb: undefined })).toBeFalse();
    expect(fastDevice({ ...pixel9a, cores: undefined })).toBeFalse();
  });

  it('decides on iOS by the system version, as Safari hides the memory', () => {
    expect(fastDevice({ platform: 'ios', osVersion: '17.0' })).toBeTrue();
    expect(fastDevice({ platform: 'ios', osVersion: '26.1' })).toBeTrue();
    expect(fastDevice({ platform: 'ios', osVersion: '16.7.10' })).toBeFalse();
  });

  it('decides in the browser by cores and memory alone', () => {
    expect(
      fastDevice({ platform: 'web', osVersion: 'mac', cores: 10, memoryGb: 8 }),
    ).toBeTrue();
    expect(
      fastDevice({ platform: 'web', osVersion: 'mac', cores: 4, memoryGb: 8 }),
    ).toBeFalse();
    expect(
      fastDevice({ platform: 'web', osVersion: '', cores: 10 }),
    ).toBeFalse();
  });

  it('counts an unreadable system version as slow', () => {
    expect(fastDevice({ ...pixel9a, osVersion: '' })).toBeFalse();
    expect(fastDevice({ platform: 'ios', osVersion: 'unknown' })).toBeFalse();
  });
});

describe('overlayBlur', () => {
  it('blurs behind overlays only on fast devices', () => {
    expect(overlayBlur(true, false)).toBeTrue();
    expect(overlayBlur(false, false)).toBeFalse();
  });

  it('never blurs while the app moves less', () => {
    expect(overlayBlur(true, true)).toBeFalse();
    expect(overlayBlur(false, true)).toBeFalse();
  });
});
