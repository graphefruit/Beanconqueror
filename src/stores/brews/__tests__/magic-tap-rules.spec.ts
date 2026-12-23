import {
  magicTapAction,
  MagicTapTimer,
  spokenStopTime,
} from '../magic-tap-rules';

const UNUSED: MagicTapTimer = {
  awaitsShot: false,
  running: false,
  started: false,
  flowPoints: 0,
};

describe('magic tap rules', () => {
  const cases: [string, Partial<MagicTapTimer>, string][] = [
    ['starts an unused timer', {}, 'start'],
    [
      'ends no brew in the wait for the machine, only that',
      { awaitsShot: true, running: true, started: true, flowPoints: 3 },
      'stopWaiting',
    ],
    [
      'stops a running brew, also before its first second',
      { running: true, started: true },
      'stop',
    ],
    [
      'leaves a finished brew alone, also one stopped before its first second',
      { started: true },
      'resetFirst',
    ],
    ['leaves a graph alone that holds values', { flowPoints: 3 }, 'resetFirst'],
  ];
  cases.forEach(([name, timer, action]) =>
    it(name, () => {
      expect(magicTapAction({ ...UNUSED, ...timer })).toBe(action);
    }),
  );

  it('says the time as minutes and seconds', () => {
    expect(spokenStopTime(0)).toBe('0:00');
    expect(spokenStopTime(42)).toBe('0:42');
    expect(spokenStopTime(65)).toBe('1:05');
    expect(spokenStopTime(605)).toBe('10:05');
  });
});
