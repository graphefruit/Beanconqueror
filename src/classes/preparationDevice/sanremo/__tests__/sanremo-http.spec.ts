import {
  parseSanremoResult,
  parseSanremoScheduler,
  SanremoApiError,
} from '../sanremo-api';
import { sanremoGet, sanremoRequest } from '../sanremo-http';

describe('Sanremo HTTP', () => {
  let fetch: jasmine.Spy;

  // CapacitorHttp is a plugin proxy that a spy cannot replace; on the web it goes through fetch.
  function answer(body: BodyInit | object, status = 200) {
    fetch.and.callFake(() =>
      Promise.resolve(
        typeof body === 'string'
          ? new Response(body, { status })
          : Response.json(body, { status }),
      ),
    );
  }

  async function failure(run: Promise<unknown>): Promise<SanremoApiError> {
    try {
      await run;
    } catch (error) {
      return error as SanremoApiError;
    }
    throw new Error('did not fail');
  }

  beforeEach(() => {
    fetch = spyOn(window, 'fetch');
  });

  it('asks the machine and hands the parsed answer on', async () => {
    answer({ result: true });

    await expectAsync(
      sanremoGet(
        'http://192.168.1.20',
        '/api/scheduler/on',
        parseSanremoResult,
      ),
    ).toBeResolved();
    expect(String(fetch.calls.mostRecent().args[0])).toBe(
      'http://192.168.1.20/api/scheduler/on',
    );
  });

  it('reads JSON the machine sends as text', async () => {
    answer('{"tempGroup": 95.2}');

    const data = await sanremoGet(
      'http://ip',
      '/api/temperature/group',
      (d) => d,
    );

    expect(data).toEqual({ tempGroup: 95.2 });
  });

  it('reads the scheduler of a machine that sends a trailing comma', async () => {
    // As a Sanremo YOU (NetSoftware-httpd/0.3) answered on 6 Dec 2026, shortened.
    answer(
      '{"enabled":0,"slot1":{"onHH":7,"onMM":0,"offHH":9,"offMM":0,"maskDays":3,"ecoMode":0,},"slot2":{"onHH":0,"onMM":0,"offHH":0,"offMM":0,"maskDays":0,"ecoMode":0}}',
    );

    const scheduler = await sanremoGet(
      'http://ip',
      '/api/scheduler',
      parseSanremoScheduler,
    );

    expect(scheduler.enabled).toBeFalse();
    expect(scheduler.slots[0]).toEqual({
      onHour: 7,
      onMinute: 0,
      offHour: 9,
      offMinute: 0,
      days: 3,
      after: 'off',
    });
  });

  it('hands text that is no JSON to the parser, which refuses it', async () => {
    answer('OK');

    const error = await failure(
      sanremoGet('http://ip', '/api/scheduler/on', parseSanremoResult),
    );

    expect(error.code).toBe('BAD_ANSWER');
  });

  it('reports an error status without reading the answer', async () => {
    answer({ result: true }, 503);
    const parse = jasmine.createSpy('parse');

    const error = await failure(sanremoGet('http://ip', '/api/id', parse));

    expect(error.code).toBe('HTTP_STATUS');
    expect(error.message).toBe('HTTP_STATUS: 503');
    expect(parse).not.toHaveBeenCalled();
  });

  it('reports a machine it cannot reach', async () => {
    fetch.and.rejectWith(new Error('connection refused'));

    const error = await failure(sanremoRequest('http://ip/api/runtime', 800));

    expect(error.code).toBe('UNREACHABLE');
  });

  it('gives the status and the data of any answer for a probe', async () => {
    answer({ status: 1 }, 404);

    await expectAsync(
      sanremoRequest('http://ip/api/runtime', 800),
    ).toBeResolvedTo({
      status: 404,
      data: { status: 1 },
    });
  });
});
