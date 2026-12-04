import {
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
