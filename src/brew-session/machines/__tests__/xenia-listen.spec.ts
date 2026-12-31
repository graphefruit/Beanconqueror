import { jsonResponse } from '../../__tests__/fake-network';
import { OVERVIEW, runScript } from '../../__tests__/xenia-stub';
import { advance, pendingTimers } from '../../../test-utils/fake-clock';
import { useXenia } from './use-xenia';

/** How a brew hears of its Xenia: what it measures, and for how long. */
describe('XeniaBrewMachine, listened to', () => {
  const xenia = useXenia();
  const { connect, listen, start, received, commands, asked, notices } = xenia;

  describe('its readings', () => {
    it('are numbers to a hundredth, also where the machine sends text', async () => {
      await connect();
      (window.fetch as jasmine.Spy).and.resolveTo(
        jsonResponse({ BG_SENS_TEMP_A: '92.678', PU_SENS_PRESS: 8.614 }),
      );
      listen();
      await advance();
      expect(xenia.brew.frames()).toEqual([
        { pressure: 8.61, temperature: 92.68 },
      ]);
    });

    it('stop while it does not answer, and go on after that', async () => {
      await connect();
      await start();
      await advance(3000);
      const { length } = xenia.brew.frames();
      xenia.stub.silent.add(OVERVIEW);
      await advance(2000);
      expect(xenia.brew.frames().length).toBe(length);
      xenia.stub.silent.delete(OVERVIEW);
      await advance(2000);
      expect(xenia.brew.frames().length).toBe(length + 4);
      expect(notices()).toEqual([]);
    });

    it('stop while it answers with an error', async () => {
      await connect();
      await start();
      await advance(3000);
      const { length } = xenia.brew.frames();
      xenia.stub.failing.add(OVERVIEW);
      await advance(2000);
      expect(xenia.brew.frames().slice(length)).toEqual([]);
    });

    for (const way of ['silent', 'failing'] as const) {
      it(`say once that it is lost when none has come for four seconds (${way})`, async () => {
        await connect();
        await start();
        await advance(3000);
        xenia.brew.forget();
        xenia.stub[way].add(OVERVIEW);
        await advance(3500);
        expect(xenia.brew.told).toEqual([]);
        await advance(10_000);
        expect(xenia.brew.told).toEqual([[7000, 'lost']]);

        xenia.stub[way].delete(OVERVIEW);
        await advance(1000);
        xenia.stub[way].add(OVERVIEW);
        await advance(10_000);
        expect(xenia.brew.all('lost').length).toBe(2);
      });
    }

    it('say that it is lost after four seconds also where none has come at all', async () => {
      await connect();
      xenia.stub.silent.add(OVERVIEW);
      listen();
      await advance(10_000);
      expect(xenia.brew.news()).toEqual([[4000, 'lost']]);
    });

    it('leave out what an answer lacks', async () => {
      await connect();
      const answer = (values: object) =>
        (window.fetch as jasmine.Spy).and.callFake(() =>
          Promise.resolve(jsonResponse(values)),
        );
      answer({ PU_SENS_PRESS: 0, BG_SENS_TEMP_A: null });
      listen();
      await advance();
      answer({ BG_SENS_TEMP_A: 92.7 });
      await advance(500);
      expect(xenia.brew.frames()).toEqual([
        { pressure: 0 },
        { temperature: 92.7 },
      ]);
    });

    for (const { celsius, told } of [
      { celsius: 70, told: [] },
      { celsius: 70.1, told: [70.1] },
      { celsius: 93.456, told: [93.46] },
    ]) {
      it(`${told.length > 0 ? 'tell' : 'do not tell'} that it is set to ${celsius} degrees`, async () => {
        await connect({ celsius });
        await start();
        await advance(10_000);
        const targets = xenia.brew
          .frames()
          .map((frame) => frame.targetTemperature);
        expect(targets.filter((target) => target !== undefined)).toEqual(told);
      });
    }

    it('go on after a pause at once, without another question for that temperature', async () => {
      await connect();
      await start();
      await advance(5000);
      xenia.end();
      xenia.stub.asked.length = 0;
      listen(true);
      await advance(3000);
      expect(asked()).toEqual(
        [0, 500, 1000, 1500, 2000, 2500, 3000].map((ms) => [ms, OVERVIEW]),
      );
      expect(commands()).toEqual([runScript(3)]);
      expect(xenia.brew.news()).toEqual([]);
      expect(xenia.brew.frames()[0].pressure).toBe(5);
    });
  });

  it('runs one timer until the end, and none before and after', async () => {
    await connect();
    expect(pendingTimers()).toEqual([]);
    await start();
    for (let ms = 0; ms < 3000; ms += 100) {
      expect(pendingTimers().length).toBe(1);
      await advance(100);
    }
    xenia.end();
    expect(pendingTimers()).toEqual([]);
  });

  it('is asked for nothing when the brew ends at once', async () => {
    await connect();
    await start();
    xenia.end();
    await advance(5000);
    expect(xenia.stub.asked).toEqual([]);
    expect(commands()).toEqual([runScript(3)]);
  });

  for (const { answer, askedAt } of [
    { answer: 'a reading', askedAt: 1000 },
    { answer: 'what the look after two seconds finds', askedAt: 2000 },
    { answer: 'the temperature it is set to', askedAt: 2500 },
  ]) {
    it(`has ended for ${answer} that comes later, and is asked no more`, async () => {
      await connect();
      xenia.stub.ignoresScripts = true;
      await start();
      await advance(askedAt - 100);
      xenia.stub.answersAfter = 300;
      await advance(200);
      const questions = xenia.stub.asked.length;
      const [told, orders] = [xenia.brew.told.length, commands().length];
      xenia.end();
      await advance(5000);

      // Those that were under way have reached it.
      expect(xenia.stub.asked.length).toBe(
        questions + (askedAt === 1000 ? 1 : 2),
      );
      expect(xenia.brew.told.length).toBe(told);
      expect(commands().length).toBe(orders);
    });
  }

  it('is read once when it is listened to twice, by who came last', async () => {
    await connect();
    await start();
    const [first, endFirst] = [xenia.brew, xenia.end];
    listen();
    await advance(3000);
    expect(pendingTimers().length).toBe(1);
    expect(first.frames()).toEqual([]);
    expect(xenia.brew.frames().length).toBe(8);
    // The look belonged to the start before.
    expect(asked().filter(([ms]) => ms === 2000).length).toBe(1);

    endFirst();
    await advance(1000);
    expect(xenia.brew.frames().length).toBe(10);
  });

  it('brews twice, each time with all it does', async () => {
    await connect({ firstDrip: 4, grams: 34 });
    const shot = async () => {
      xenia.stub.received.length = 0;
      xenia.stub.asked.length = 0;
      await start();
      await advance(8000);
      await xenia.machine.firstDrip();
      await advance(8000);
      await xenia.machine.stop('weightReached');
      xenia.end();
      await advance(3000);
      return { told: xenia.brew.told, received: received(), asked: asked() };
    };
    const first = await shot();
    expect(first.received.length).toBe(3);
    expect(await shot()).toEqual(first);
  });
});
