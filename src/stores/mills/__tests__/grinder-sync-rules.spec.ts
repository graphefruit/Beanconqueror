import { Mill } from '../../../classes/mill/mill';
import { IGrindScale, IMill } from '../../../interfaces/mill/iMill';
import {
  answered,
  awayView,
  begun,
  entered,
  formValue,
  goOn,
  overdue,
  ready,
  SyncField,
  SyncInput,
  SyncStep,
  syncView,
  taken,
  takesPart,
  toldValues,
  turned,
} from '../grinder-sync-rules';

const MICRONS: IGrindScale = { kind: 'micron', step: 1, min: 0, max: 1000 };

type Values = Partial<Record<SyncField, string | number>>;

/** A form with `values`, a grinder that tells `reading` and, with `extra`, more about both. */
function input(
  values: Values,
  reading: SyncInput['reading'] = {},
  {
    cleared = [],
    held,
    ...extra
  }: Partial<SyncInput> & { cleared?: SyncField[]; held?: SyncField } = {},
): SyncInput {
  const fields = Object.entries(values).map(([field, value]) => [
    field,
    {
      ...formValue(field as SyncField, value, MICRONS),
      isCleared: cleared.includes(field as SyncField),
      isHeld: held === field,
    },
  ]);
  return {
    fields: Object.fromEntries(fields) as SyncInput['fields'],
    reading,
    limits: {
      mill_speed: { min: 500, max: 1500, step: 1 },
      mill_feed: { min: 10, max: 65, step: 1 },
    },
    takesValues: true,
    isTurning: false,
    ...extra,
  };
}

const lowFeed: Partial<SyncInput> = {
  limits: {
    mill_speed: { min: 500, max: 1500, step: 1 },
    mill_feed: { min: 10, max: 40, step: 1 },
  },
};

describe('grinder-sync-rules', () => {
  describe('takesPart', () => {
    const all = new Set<SyncField>(['grind_size', 'mill_speed', 'mill_feed']);
    const mill = (fields: Partial<IMill>): IMill =>
      Object.assign(new Mill(), { grind_scale: MICRONS }, fields);

    it('goes by what the form shows and the grinder has', () => {
      const whole = mill({ has_adjustable_feed: true });

      expect(takesPart(whole, all)).toEqual([
        'grind_size',
        'mill_speed',
        'mill_feed',
      ]);
      expect(takesPart(whole, new Set(['mill_feed']))).toEqual(['mill_feed']);
      expect(takesPart(mill({ has_adjustable_speed: false }), all)).toEqual([
        'grind_size',
      ]);
    });

    it('leaves out a grind size that is not in micrometres, but not the speed', () => {
      const clicks = mill({
        grind_scale: { kind: 'clicks', step: 1, min: 0, max: 40 },
      });

      expect(takesPart(clicks, all)).toEqual(['mill_speed']);
      expect(takesPart(mill({ grind_scale: undefined }), all)).toEqual([
        'mill_speed',
      ]);
    });
  });

  describe('reads', () => {
    it('whatever old data have in a field', () => {
      const none = { value: undefined, isEmpty: true };
      for (const field of ['mill_speed', 'mill_feed'] as const) {
        expect(formValue(field, '800', MICRONS).value).toBe(800);
        for (const raw of [0, '0', '', ' ', null, undefined, {}]) {
          expect(formValue(field, raw, MICRONS)).toEqual(none);
        }
        for (const raw of ['fast', -5, NaN]) {
          expect(formValue(field, raw, MICRONS)).toEqual({
            value: undefined,
            isEmpty: false,
          });
        }
      }
      expect(formValue('grind_size', null, MICRONS)).toEqual(none);
      expect(formValue('grind_size', 300, MICRONS).value).toBe(300);
      expect(formValue('grind_size', '12 clicks', MICRONS)).toEqual({
        value: undefined,
        isEmpty: false,
      });
    });

    it('a grind size beyond the scale only where the grinder stands there', () => {
      expect(formValue('grind_size', '1010', MICRONS, 1010).value).toBe(1010);
      expect(formValue('grind_size', '1010', MICRONS, 900).value).toBe(
        undefined,
      );
      expect(formValue('grind_size', '', MICRONS, 1010).value).toBe(undefined);
    });

    it('what the grinder tells in the steps of the form', () => {
      expect(
        toldValues({ grind: 262.4, speed: 800.2, feed: 40 }, MICRONS),
      ).toEqual({ grind_size: 262, mill_speed: 800, mill_feed: 40 });
    });

    it('a grind size of 0, but no speed or feed of 0', () => {
      const told = toldValues({ grind: 0, speed: 0, feed: 0 }, MICRONS);

      expect(told.grind_size).toBe(0);
      expect(told.mill_speed).toBeUndefined();
      expect(told.mill_feed).toBeUndefined();
      expect(toldValues({}, MICRONS).grind_size).toBeUndefined();
    });

    it('a grind size beyond the scale as it is, not as its end', () => {
      const short = { ...MICRONS, max: 200 };

      expect(toldValues({ grind: 262 }, short).grind_size).toBe(262);
    });
  });

  describe('at the beginning', () => {
    it('keeps the grind size of the form as the target and sends nothing', () => {
      const step = begun(input({ grind_size: '300' }, { grind_size: 262 }));

      expect(step.put).toBeUndefined();
      expect(step.send).toBeUndefined();
      expect(syncView(step.state, input({ grind_size: '300' })).line).toEqual({
        kind: 'stands-at',
        at: 262,
        target: 300,
      });
    });

    it('sends a speed that differs, and nothing where it is the same', () => {
      const reading = { mill_speed: 800 };

      expect(begun(input({ mill_speed: 900 }, reading)).send).toEqual({
        mill_speed: 900,
      });
      expect(begun(input({ mill_speed: 800 }, reading)).send).toBeUndefined();
    });

    it('fills what is empty, all at once', () => {
      const reading = { grind_size: 0, mill_speed: 800, mill_feed: 40 };
      const empty = { grind_size: '', mill_speed: 0, mill_feed: 0 };

      expect(begun(input(empty, reading)).put).toEqual(reading);
    });

    it('leaves empty what the user has emptied', () => {
      const step = begun(
        input(
          { grind_size: '', mill_speed: 0 },
          { grind_size: 262, mill_speed: 800 },
          { cleared: ['grind_size', 'mill_speed'] },
        ),
      );

      expect(step.put).toBeUndefined();
      expect(step.send).toBeUndefined();
    });

    it('takes no speed of a preset, but the grind size', () => {
      const step = begun(
        input(
          { grind_size: '', mill_speed: 0 },
          { grind_size: 262, mill_speed: 1200 },
          { takesValues: false },
        ),
      );

      expect(step.put).toEqual({ grind_size: 262 });
    });

    it('takes no grind size while the burrs are being turned', () => {
      const empty = { grind_size: '' };
      const turning = input(empty, { grind_size: 250 }, { isTurning: true });
      const { state, put } = begun(turning);
      expect(put).toBeUndefined();
      expect(syncView(state, turning).line).toEqual({ kind: 'connected' });

      const rest = input(empty, { grind_size: 262 });
      expect(turned(state, 'grind_size', rest).put).toEqual({
        grind_size: 262,
      });
    });

    it('sends to a grinder that does not tell whether a preset is chosen', () => {
      const step = begun(
        input(
          { mill_speed: 900 },
          { mill_speed: 800 },
          { takesValues: undefined },
        ),
      );

      expect(step.send).toEqual({ mill_speed: 900 });
    });

    it('takes up a field that comes later', () => {
      const { state } = begun(input({ mill_speed: 800 }, { mill_speed: 800 }));
      const step = goOn(
        state,
        input(
          { mill_speed: 800, mill_feed: 50 },
          { mill_speed: 800, mill_feed: 40 },
        ),
      );

      expect(step.send).toEqual({ mill_feed: 50 });
      expect(goOn(step.state, input({})).state).toEqual({});
    });
  });

  describe('when the form changes', () => {
    const before = begun(
      input(
        { grind_size: '262', mill_speed: 800 },
        { grind_size: 262, mill_speed: 800 },
      ),
    ).state;

    it('makes another grind size the target, and a text none', () => {
      const line = (grind_size: string) => {
        const now = input({ grind_size }, { grind_size: 262 });
        const step = entered(before, 'grind_size', now);
        expect(step.send).toBeUndefined();
        return syncView(step.state, now).line;
      };

      expect(line('300')).toEqual({
        kind: 'stands-at',
        at: 262,
        target: 300,
      });
      for (const grind of ['12 clicks', '2000', '262']) {
        expect(line(grind)).toEqual({ kind: 'stands-at', at: 262 });
      }
    });

    it('sends nothing for a value that is taken out', () => {
      const now = input(
        { grind_size: '', mill_speed: 0 },
        { grind_size: 262, mill_speed: 800 },
        { cleared: ['grind_size', 'mill_speed'] },
      );
      const grind = entered(before, 'grind_size', now);
      const speed = entered(grind.state, 'mill_speed', now);

      expect(grind.put).toBeUndefined();
      expect(speed.put).toBeUndefined();
      expect(speed.send).toBeUndefined();
      expect(syncView(speed.state, now).line).toEqual({
        kind: 'stands-at',
        at: 262,
      });
      expect(syncView(speed.state, now).notes).toEqual({});
    });

    it('sends the old value again while another one is on its way', () => {
      const sent = entered(
        before,
        'mill_speed',
        input({ mill_speed: 900 }, { mill_speed: 800 }),
      );
      const back = entered(
        sent.state,
        'mill_speed',
        input({ mill_speed: 800 }, { mill_speed: 800 }),
      );

      expect(back.send).toEqual({ mill_speed: 800 });
    });

    it('takes what was sent before for no turn of the user', () => {
      const sent = entered(
        before,
        'mill_speed',
        input({ mill_speed: 900 }, { mill_speed: 800 }),
      );
      for (const [speed, cleared] of [
        [200, []],
        [0, ['mill_speed']],
      ] as [number, SyncField[]][]) {
        const { state } = entered(
          sent.state,
          'mill_speed',
          input({ mill_speed: speed }, { mill_speed: 800 }, { cleared }),
        );
        const now = input(
          { mill_speed: speed },
          { mill_speed: 900 },
          { cleared },
        );
        const echo = turned(state, 'mill_speed', now);
        expect(echo.put).toBeUndefined();

        const byHand = { ...now, reading: { mill_speed: 1000 } };
        expect(turned(echo.state, 'mill_speed', byHand).put).toEqual({
          mill_speed: 1000,
        });
      }
    });
  });

  describe('when the grinder is turned', () => {
    const turn = (
      values: Values,
      from: SyncInput['reading'],
      to: SyncInput['reading'],
      field: SyncField,
      extra: Parameters<typeof input>[2] = {},
    ): SyncStep =>
      turned(
        begun(input(values, from, extra)).state,
        field,
        input(values, to, extra),
      );

    it('follows it where both were the same', () => {
      expect(
        turn(
          { grind_size: '262' },
          { grind_size: 262 },
          { grind_size: 270 },
          'grind_size',
        ).put,
      ).toEqual({ grind_size: 270 });
      expect(
        turn(
          { mill_speed: 800 },
          { mill_speed: 800 },
          { mill_speed: 900 },
          'mill_speed',
        ).put,
      ).toEqual({ mill_speed: 900 });
    });

    it('fills what the user has emptied', () => {
      const values = { grind_size: '', mill_speed: 0 };
      const from = { grind_size: 262, mill_speed: 800 };
      const cleared: SyncField[] = ['grind_size', 'mill_speed'];

      expect(
        turn(values, from, { ...from, grind_size: 270 }, 'grind_size', {
          cleared,
        }).put,
      ).toEqual({ grind_size: 270 });
      expect(
        turn(values, from, { ...from, mill_speed: 900 }, 'mill_speed', {
          cleared,
        }).put,
      ).toEqual({ mill_speed: 900 });
    });

    it('keeps an open target and says so once it is reached', () => {
      const values = { grind_size: '300' };
      const on = turn(
        values,
        { grind_size: 250 },
        { grind_size: 260 },
        'grind_size',
      );
      expect(on.put).toBeUndefined();
      expect(on.reached).toBeUndefined();
      expect(syncView(on.state, input(values)).line).toEqual({
        kind: 'stands-at',
        at: 260,
        target: 300,
      });

      const there = input(values, { grind_size: 300 });
      const reached = turned(on.state, 'grind_size', there);
      expect(reached.reached).toBeTrue();
      expect(syncView(reached.state, there).line).toEqual({
        kind: 'stands-at',
        at: 300,
      });
    });

    it('leaves a text in the grind size', () => {
      expect(
        turn(
          { grind_size: '12 clicks' },
          { grind_size: 262 },
          { grind_size: 270 },
          'grind_size',
        ).put,
      ).toBeUndefined();
    });

    it('leaves a field that has the focus', () => {
      for (const field of ['grind_size', 'mill_speed'] as const) {
        expect(
          turn(
            { grind_size: '262', mill_speed: 800 },
            { grind_size: 262, mill_speed: 800 },
            { grind_size: 270, mill_speed: 900 },
            field,
            { held: field },
          ).put,
        ).toBeUndefined();
      }
    });

    it('takes nothing of a preset and sends the value of the form on N', () => {
      const values = { mill_speed: 800 };
      const chosen = input(
        values,
        { mill_speed: 1200 },
        { takesValues: false },
      );
      const { state } = begun(input(values, { mill_speed: 800 }));
      const onPreset = turned(state, 'mill_speed', chosen);
      expect(onPreset.put).toBeUndefined();
      expect(onPreset.send).toBeUndefined();
      expect(syncView(onPreset.state, chosen).waitsForNeutral).toBeTrue();

      const neutral = input(values, { mill_speed: 1200 });
      expect(ready(onPreset.state, neutral).send).toEqual(values);
      const same = input(values, { mill_speed: 800 });
      expect(ready(onPreset.state, same).send).toBeUndefined();
    });

    it('replaces a value that cannot be sent', () => {
      expect(
        turn(
          { mill_speed: 200 },
          { mill_speed: 800 },
          { mill_speed: 900 },
          'mill_speed',
        ).put,
      ).toEqual({ mill_speed: 900 });
      expect(
        turn(
          { mill_feed: 50 },
          { mill_feed: 40 },
          { mill_feed: 45 },
          'mill_feed',
          { limits: {} },
        ).put,
      ).toEqual({ mill_feed: 45 });
    });

    it('keeps a feed that only the lower speed has taken down', () => {
      const values = { mill_feed: 60 };
      const { state } = begun(input(values, { mill_feed: 60 }));
      const lower = input(values, { mill_feed: 40 }, lowFeed);
      const down = turned(state, 'mill_feed', lower);
      expect(down.put).toBeUndefined();
      expect(down.send).toBeUndefined();
      expect(syncView(down.state, lower).notes.mill_feed).toEqual({
        kind: 'out-of-range',
        limit: { min: 10, max: 40, step: 1 },
      });

      expect(goOn(down.state, input(values, { mill_feed: 40 })).send).toEqual(
        values,
      );
      const byHand = input(values, { mill_feed: 30 }, lowFeed);
      expect(turned(down.state, 'mill_feed', byHand).put).toEqual({
        mill_feed: 30,
      });
    });
  });

  describe('when the speed takes the feed down', () => {
    const kept = (feed: number) => {
      const values = { mill_feed: feed };
      const at = (mill_feed: number) => input(values, { mill_feed });
      const tried = begun(at(50));
      const refused = overdue(tried.state, 'mill_feed', at(50));
      const lower = input(values, { mill_feed: 40 }, lowFeed);
      return turned(refused.state, 'mill_feed', lower);
    };

    it('keeps a feed that was not taken, and does not send it again by itself', () => {
      for (const feed of [30, 60]) {
        const values = { mill_feed: feed };
        const step = kept(feed);
        expect(step.put).toBeUndefined();

        const higher = input(values, { mill_feed: 40 });
        expect(goOn(step.state, higher).send).toBeUndefined();
        expect(syncView(step.state, higher).notes.mill_feed).toEqual({
          kind: 'not-taken',
        });
      }
    });

    it('calls it set where it is the one that was wanted', () => {
      const step = kept(40);

      expect(
        syncView(step.state, input({ mill_feed: 40 }, { mill_feed: 40 })).notes
          .mill_feed,
      ).toEqual({ kind: 'set' });
    });
  });

  describe('when something is sent', () => {
    const values = { mill_speed: 900 };
    const before = input(values, { mill_speed: 800 });
    const told = input(values, { mill_speed: 900 });
    const sending = begun(before);
    const written = answered(sending.state, sending.send, true, before);
    const note = (step: SyncStep, now: SyncInput) =>
      syncView(step.state, now).notes.mill_speed?.kind;

    it('is set only once the grinder tells it', () => {
      expect(note(sending, before)).toBe('sending');
      expect(note(written, before)).toBe('sending');
      expect(note(turned(written.state, 'mill_speed', told), told)).toBe('set');
      expect(
        note(answered(sending.state, sending.send, true, told), told),
      ).toBe('set');
    });

    it('does not take another value for a turn meanwhile', () => {
      const other = input(values, { mill_speed: 850 });
      const step = turned(written.state, 'mill_speed', other);

      expect(step.put).toBeUndefined();
      expect(note(step, other)).toBe('sending');
    });

    it('is not taken when writing fails or nothing is told, and not sent again', () => {
      for (const step of [
        answered(sending.state, sending.send, false, before),
        overdue(written.state, 'mill_speed', before),
      ]) {
        expect(note(step, before)).toBe('not-taken');
        expect(step.send).toBeUndefined();
        expect(goOn(step.state, before).send).toBeUndefined();

        const retried = entered(step.state, 'mill_speed', before);
        expect(retried.send).toEqual(values);
        const turnedOn = input(values, { mill_speed: 1000 });
        expect(turned(step.state, 'mill_speed', turnedOn).put).toEqual({
          mill_speed: 1000,
        });
      }
    });

    it('is no failure while a preset is chosen', () => {
      const chosen = { ...before, takesValues: false };
      const step = overdue(written.state, 'mill_speed', chosen);

      expect(note(step, chosen)).toBeUndefined();
      expect(syncView(step.state, chosen).waitsForNeutral).toBeTrue();
      expect(ready(step.state, before).send).toEqual(values);
    });

    it('sends the feed after the speed, also where that was in vain', () => {
      const both = { mill_speed: 900, mill_feed: 50 };
      const reading = { mill_speed: 800, mill_feed: 40 };
      const first = begun(input(both, reading));
      expect(first.send).toEqual({ mill_speed: 900 });
      expect(
        syncView(first.state, input(both, reading)).notes.mill_feed,
      ).toEqual({ kind: 'sending' });

      expect(
        overdue(first.state, 'mill_speed', input(both, reading)).send,
      ).toEqual({ mill_feed: 50 });
      expect(
        answered(
          first.state,
          first.send,
          true,
          input(both, { ...reading, mill_speed: 900 }),
        ).send,
      ).toEqual({ mill_feed: 50 });
    });

    it('ignores an answer and a time that are out of date', () => {
      const { state } = begun(told);

      expect(answered(state, { mill_speed: 800 }, false, told).state).toEqual(
        state,
      );
      expect(overdue(state, 'mill_speed', told).state).toEqual(state);
      expect(turned(state, 'mill_feed', told).state).toEqual(state);
      expect(entered(state, 'mill_feed', told).state).toEqual(state);
    });
  });

  describe('taken', () => {
    it('brings the setting of the grinder into the form', () => {
      const now = input({ grind_size: '300' }, { grind_size: 262 });
      const step = taken(begun(now).state, now);

      expect(step.put).toEqual({ grind_size: 262 });
      expect(step.reached).toBeUndefined();
      expect(syncView(step.state, now).line).toEqual({
        kind: 'stands-at',
        at: 262,
      });
    });

    it('does nothing before the grinder has told one', () => {
      const now = input({ grind_size: '300' });

      expect(taken(begun(now).state, now).put).toBeUndefined();
    });
  });

  describe('the view', () => {
    it('names the limits of a value beyond them', () => {
      const now = input(
        { mill_speed: 200, mill_feed: 5 },
        { mill_speed: 800, mill_feed: 40 },
      );
      const step = begun(now);

      expect(step.send).toBeUndefined();
      expect(syncView(step.state, now).notes).toEqual({
        mill_speed: {
          kind: 'out-of-range',
          limit: { min: 500, max: 1500, step: 1 },
        },
        mill_feed: {
          kind: 'out-of-range',
          limit: { min: 10, max: 65, step: 1 },
        },
      });
      const onPreset = { ...now, takesValues: false };
      expect(syncView(step.state, onPreset).waitsForNeutral).toBeFalse();
    });

    it('says nothing of a feed whose limit is not told yet', () => {
      const now = input({ mill_feed: 50 }, { mill_feed: 40 }, { limits: {} });
      const step = begun(now);

      expect(step.send).toBeUndefined();
      expect(syncView(step.state, now).notes).toEqual({});
    });

    it('says nothing of a value that is being changed', () => {
      const { state } = begun(input({ mill_speed: 800 }, { mill_speed: 800 }));

      expect(syncView(state, input({ mill_speed: 850 })).notes).toEqual({});
    });

    it('has one line for each way in which the grinder is not connected', () => {
      const motto = { model: 'bookoo-motto-80' };
      const kind = (standing: Parameters<typeof awayView>[1], mill = motto) =>
        awayView(mill, standing)?.line.kind;

      expect(kind('never')).toBe('not-set-up');
      expect(kind('never', { model: undefined })).toBeUndefined();
      expect(kind('away', { model: undefined })).toBe('away');
      expect(kind('searching')).toBe('searching');
      expect(kind('unreachable')).toBe('not-found');
      expect(kind('bluetooth-off')).toBe('bluetooth-off');
      expect(kind('permission')).toBe('permission');
    });
  });
});
