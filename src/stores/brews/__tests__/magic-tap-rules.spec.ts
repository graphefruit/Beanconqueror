import {
  magicTapAction,
  MagicTapTimer,
  spokenStopTime,
} from '../magic-tap-rules';

const UNUSED: MagicTapTimer = {
  running: false,
  started: false,
  seconds: 0,
  milliseconds: 0,
  flowPoints: 0,
};

describe('magic tap rules', () => {
  it('stops a running brew', () => {
    expect(magicTapAction({ ...UNUSED, running: true, seconds: 42 })).toBe(
      'stop',
    );
  });

  const cases: [string, Partial<MagicTapTimer>, string][] = [
    ['starts an unused timer', {}, 'start'],
    [
      'stops a running timer before its first second',
      { running: true },
      'stop',
    ],
    [
      'leaves a finished brew alone',
      { started: true, seconds: 42 },
      'resetFirst',
    ],
    [
      'leaves a brew alone that was stopped before its first second',
      { started: true },
      'resetFirst',
    ],
    ['leaves a graph alone that holds values', { flowPoints: 3 }, 'resetFirst'],
    [
      'resets a time taken over from another brew first',
      { seconds: 42 },
      'resetAndStart',
    ],
    [
      'resets such a time with milliseconds only',
      { milliseconds: 250 },
      'resetAndStart',
    ],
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
