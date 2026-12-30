import {
  findSanremo,
  isSanremoProbeHit,
  probeSanremoHost,
  readSanremoInfo,
} from '../sanremo-discovery';

describe('Finding a Sanremo YOU', () => {
  describe('asked at one address', () => {
    it('counts a 200 answer with telemetry as a machine', () => {
      const telemetry = { status: 1, tempBoilerCoffe: 93, pumpPress: 0.9 };

      expect(isSanremoProbeHit(200, telemetry)).toBeTrue();
      expect(isSanremoProbeHit(200, { status: 1, pumpPress: 0 })).toBeTrue();
      expect(isSanremoProbeHit(204, telemetry)).toBeFalse();
      expect(isSanremoProbeHit(200, { status: 1 })).toBeFalse();
      expect(isSanremoProbeHit(200, { tempBoilerCoffe: 93 })).toBeFalse();
      expect(isSanremoProbeHit(200, '<html>router</html>')).toBeFalse();
    });

    it('probes /api/runtime and counts errors as no machine', async () => {
      const fetch: jasmine.Spy = spyOn(window, 'fetch').and.callFake(() =>
        Promise.resolve(Response.json({ status: 2, tempBoilerCoffe: 60 })),
      );

      expect(await probeSanremoHost('192.168.1.40')).toBeTrue();
      expect(String(fetch.calls.mostRecent().args[0])).toBe(
        'http://192.168.1.40/api/runtime',
      );
      fetch.and.rejectWith(new Error('timeout'));
      expect(await probeSanremoHost('192.168.1.41')).toBeFalse();
    });
  });

  describe('what a found machine tells about itself', () => {
    function answers(byPath: Record<string, unknown>) {
      return spyOn(window, 'fetch').and.callFake((input) => {
        const path = new URL(
          input instanceof Request ? input.url : input.toString(),
        ).pathname;
        return path in byPath
          ? Promise.resolve(Response.json(byPath[path]))
          : Promise.reject(new Error('down'));
      });
    }

    it('takes its name, the versions and whether YOUmod reports', async () => {
      answers({
        '/api/name': { name: 'Küche' },
        '/api/id': {
          fwBoard: '12.26',
          fwDisplay: '1.39',
          serialNumber: 'SN-1',
          password: 'secret',
        },
        '/api/runtime': { status: 1, doses: { keyTea: 10924 } },
      });

      expect(await readSanremoInfo('http://192.168.1.57')).toEqual({
        name: 'Küche',
        board: '12.26',
        display: '1.39',
        youmod: true,
      });
    });

    it('is asked only of an address that is one', async () => {
      const fetch = answers({
        '/api/runtime': { status: 1, pumpPress: 0 },
        '/api/name': { name: 'Küche' },
      });
      expect(await findSanremo('192.168.1.57')).toEqual(
        jasmine.objectContaining({ name: 'Küche' }),
      );

      fetch.calls.reset();
      fetch.and.resolveTo(Response.json({ hello: 'printer' }));
      expect(await findSanremo('192.168.1.58')).toBeNull();
      expect(fetch).toHaveBeenCalledTimes(1);
    });

    it('is still told when one of its answers never comes', async () => {
      spyOn(window, 'fetch').and.returnValue(new Promise(() => undefined));
      jasmine.clock().install();
      try {
        const info = readSanremoInfo('http://192.168.1.57');
        jasmine.clock().tick(3000);

        expect(await info).toEqual({
          name: '',
          board: '',
          display: '',
          youmod: false,
        });
      } finally {
        jasmine.clock().uninstall();
      }
    });

    it('leaves out what it does not answer', async () => {
      answers({ '/api/runtime': { status: 1, doses: { keyTea: 40 } } });

      expect(await readSanremoInfo('http://192.168.1.40')).toEqual({
        name: '',
        board: '',
        display: '',
        youmod: false,
      });
    });
  });
});
