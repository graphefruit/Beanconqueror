import {
  isSanremoBrewing,
  isSanremoShotShown,
  nextSanremoStopStep,
  noteSanremoStopStatus,
  SanremoStopWatch,
} from '../sanremo-stop-rules';

describe('nextSanremoStopStep', () => {
  const watch = (
    groupStatus: number,
    options: Partial<SanremoStopWatch> = {},
  ): SanremoStopWatch => ({
    groupStatus,
    sawEnd: false,
    resent: false,
    ...options,
  });

  it('waits until 3 s even when a fresh status shows the shot running', () => {
    expect(nextSanremoStopStep(watch(2), 600)).toBe('wait');
    expect(nextSanremoStopStep(watch(2, { statusAfterMs: 1500 }), 2999)).toBe(
      'wait',
    );
  });

  it('keeps watching a 0 for a restart before confirming', () => {
    expect(nextSanremoStopStep(watch(0, { sawEnd: true }), 900)).toBe('wait');
    expect(nextSanremoStopStep(watch(0, { sawEnd: true }), 1999)).toBe('wait');
  });

  for (const ended of [5, 6]) {
    it(`treats groupStatus ${ended} as an ended shot and never resends`, () => {
      expect(nextSanremoStopStep(watch(ended, { sawEnd: true }), 1999)).toBe(
        'wait',
      );
      expect(
        nextSanremoStopStep(watch(ended, { statusAfterMs: 1500 }), 3000),
      ).toBe('confirmed');
    });
  }

  it('confirms when the status is still 0 after 2 s', () => {
    expect(nextSanremoStopStep(watch(0, { sawEnd: true }), 2000)).toBe(
      'confirmed',
    );
    expect(
      nextSanremoStopStep(watch(0, { sawEnd: true, resent: true }), 2000),
    ).toBe('confirmed');
  });

  it('resends once when a status from 900 ms after the stop still runs at 3 s', () => {
    expect(nextSanremoStopStep(watch(2, { statusAfterMs: 900 }), 3000)).toBe(
      'resend',
    );
  });

  it('resends after 1 s on the Wi-Fi stop of YOUmod, which never toggles, once a fresh status still runs', () => {
    const ws = (options: Partial<SanremoStopWatch>) =>
      watch(1, { route: 'youmodWsStop', ...options });
    expect(nextSanremoStopStep(ws({ statusAfterMs: 950 }), 999)).toBe('wait');
    expect(nextSanremoStopStep(ws({ statusAfterMs: 950 }), 1000)).toBe(
      'resend',
    );
    expect(nextSanremoStopStep(ws({ statusAfterMs: 800 }), 1500)).toBe('wait');
    expect(nextSanremoStopStep(ws({ statusAfterMs: 800 }), 3000)).toBe(
      'failed',
    );
  });

  for (const route of ['key220', 'youmodStop', 'youmodWeightStop'] as const) {
    it(`keeps the 3 s for ${route}`, () => {
      expect(
        nextSanremoStopStep(watch(1, { route, statusAfterMs: 1500 }), 2999),
      ).toBe('wait');
    });
  }

  it('never resends without a status from 900 ms after the stop', () => {
    expect(nextSanremoStopStep(watch(2), 3000)).toBe('failed');
    expect(nextSanremoStopStep(watch(2, { statusAfterMs: 899 }), 5000)).toBe(
      'failed',
    );
  });

  it('resends at once on a restart after a 0', () => {
    expect(nextSanremoStopStep(watch(3, { sawEnd: true }), 1000)).toBe(
      'resend',
    );
  });

  it('gives up after the resend was ignored or the shot restarted again', () => {
    expect(
      nextSanremoStopStep(
        watch(2, { resent: true, statusAfterMs: 2000 }),
        3000,
      ),
    ).toBe('failed');
    expect(
      nextSanremoStopStep(watch(2, { sawEnd: true, resent: true }), 100),
    ).toBe('failed');
  });

  it('resends at once when the running volume drops without a reported end', () => {
    const w = watch(1, { statusAfterMs: 300 });
    noteSanremoStopStatus(w, 1, 35.2);
    expect(nextSanremoStopStep(w, 300)).toBe('wait');
    w.statusAfterMs = 1500;
    noteSanremoStopStatus(w, 1, 0.5);
    expect(nextSanremoStopStep(w, 1500)).toBe('resend');
  });

  it('takes a volume drop before 900 ms for jitter, not a restart', () => {
    const w = watch(1, { statusAfterMs: 300 });
    noteSanremoStopStatus(w, 1, 36.2);
    w.statusAfterMs = 600;
    noteSanremoStopStatus(w, 1, 36.1);
    expect(nextSanremoStopStep(w, 600)).toBe('wait');
  });

  it('takes a cleared volume on the way to the end for no restart', () => {
    const w = watch(1, { statusAfterMs: 300 });
    noteSanremoStopStatus(w, 1, 36.2);
    w.statusAfterMs = 1000;
    noteSanremoStopStatus(w, 1, 0);
    expect(nextSanremoStopStep(w, 1000)).toBe('wait');
  });

  it('does not resend on a rising volume', () => {
    const w = watch(1);
    for (const vol of [35.2, 36.2, 37]) {
      noteSanremoStopStatus(w, 1, vol);
      expect(nextSanremoStopStep(w, 600)).toBe('wait');
    }
  });

  it('ignores the volume of an ended shot', () => {
    const w = watch(1);
    noteSanremoStopStatus(w, 1, 0.5);
    noteSanremoStopStatus(w, 0, 40);
    noteSanremoStopStatus(w, 1, 1);
    expect(w.maxRunningVol).toBe(1);
    expect(nextSanremoStopStep(w, 600)).toBe('wait');
  });

  it('ignores a status without a volume', () => {
    const w = watch(1);
    noteSanremoStopStatus(w, 1, 35.2);
    noteSanremoStopStatus(w, 1, NaN);
    expect(w.maxRunningVol).toBe(35.2);
    expect(nextSanremoStopStep(w, 600)).toBe('wait');
  });

  it('gives up when the volume drops again after the resend', () => {
    const w = watch(1, { resent: true, statusAfterMs: 1000 });
    noteSanremoStopStatus(w, 1, 20);
    noteSanremoStopStatus(w, 1, 0.5);
    expect(nextSanremoStopStep(w, 600)).toBe('failed');
  });
});

describe('the shot a stop watches', () => {
  it('is the program shown by groupStatus for key 220, whatever the phase', () => {
    expect(isSanremoShotShown('key220', 2, 0)).toBeTrue();
    expect(isSanremoShotShown('key220', 0, 3)).toBeFalse();
    expect(isSanremoShotShown(undefined, 0, 3)).toBeFalse();
  });

  it('is also a running phase without a program for cmd 3, which a slot shot may report', () => {
    expect(isSanremoShotShown('youmodStop', 0, 3)).toBeTrue();
    expect(isSanremoShotShown('youmodStop', 1, 0)).toBeTrue();
    expect(isSanremoShotShown('youmodStop', 0, 0)).toBeFalse();
  });

  it('counts a running phase for the Wi-Fi stop of YOUmod, which carries value 0 and never toggles', () => {
    expect(isSanremoShotShown('youmodWsStop', 0, 3)).toBeTrue();
    expect(isSanremoShotShown('youmodWsStop', 0, 0)).toBeFalse();
    expect(isSanremoShotShown('youmodWsStop', 6, 2)).toBeFalse();
  });

  it('counts a running phase for 245 like for cmd 3, as neither toggles', () => {
    expect(isSanremoShotShown('youmodWeightStop', 0, 3)).toBeTrue();
    expect(isSanremoShotShown('youmodWeightStop', 0, 0)).toBeFalse();
    expect(isSanremoShotShown('youmodWeightStop', 5, 2)).toBeFalse();
  });

  for (const other of [5, 6]) {
    it(`is never a rinse or paddle run (${other}), which cmd 3 might cancel`, () => {
      expect(isSanremoShotShown('youmodStop', other, 2)).toBeFalse();
    });
  }

  it('lets cmd 3 resend for a slot shot that shows only its phase', () => {
    const w: SanremoStopWatch = {
      route: 'youmodStop',
      groupStatus: 0,
      statusPhase: 2,
      sawEnd: false,
      resent: false,
      statusAfterMs: 1200,
    };
    expect(nextSanremoStopStep(w, 3000)).toBe('resend');
  });

  it('confirms cmd 3 once the phase has ended', () => {
    const w: SanremoStopWatch = {
      route: 'youmodStop',
      groupStatus: 0,
      statusPhase: 3,
      sawEnd: false,
      resent: false,
    };
    noteSanremoStopStatus(w, 0, 20, 0);
    expect(w.statusPhase).toBe(0);
    expect(nextSanremoStopStep(w, 2000)).toBe('confirmed');
  });

  it('counts the volume of a slot shot that shows only its phase', () => {
    const w: SanremoStopWatch = {
      route: 'youmodStop',
      groupStatus: 0,
      sawEnd: false,
      resent: false,
    };
    noteSanremoStopStatus(w, 0, 20, 2);
    expect(w.maxRunningVol).toBe(20);
  });
});

describe('isSanremoBrewing', () => {
  it('brews while the machine reports a program or a running phase', () => {
    expect(isSanremoBrewing(2, 0)).toBeTrue();
    expect(isSanremoBrewing(5, 0)).toBeTrue();
    expect(isSanremoBrewing(0, 3)).toBeTrue();
    expect(isSanremoBrewing(undefined, 3)).toBeTrue();
  });

  it('does not brew with both 0', () => {
    expect(isSanremoBrewing(0, 0)).toBeFalse();
  });

  it('takes a value that is not a number for nothing', () => {
    expect(isSanremoBrewing(NaN, 0)).toBeFalse();
    expect(isSanremoBrewing(undefined, undefined)).toBeFalse();
    expect(isSanremoBrewing(0, NaN)).toBeFalse();
    expect(isSanremoBrewing(0, Infinity)).toBeFalse();
  });
});
