import {
  isSanremoProbeHit,
  probeSanremoHost,
  readSanremoInfo,
  SANREMO_SCAN_PARALLEL,
  sanremoSearchCandidates,
  sanremoSubnetCandidates,
  scanSanremoSubnet,
} from '../sanremo-discovery';

describe('Finding a Sanremo YOU', () => {
  describe('HTTP search in the /24 network', () => {
    it('lists .1 to .254 without the own device', () => {
      const candidates = sanremoSubnetCandidates('10.0.5.7');

      expect(candidates.length).toBe(253);
      expect(candidates[0]).toBe('10.0.5.1');
      expect(candidates).not.toContain('10.0.5.7');
      expect(candidates[candidates.length - 1]).toBe('10.0.5.254');
      expect(sanremoSubnetCandidates('nonsense')).toEqual([]);
    });

    it('searches the network of the phone, else the one of the address known', () => {
      expect(sanremoSearchCandidates('10.0.5.7', '').length).toBe(253);
      expect(sanremoSearchCandidates(null, 'http://192.168.178.40')[0]).toBe(
        '192.168.178.1',
      );
      expect(sanremoSearchCandidates(null, 'http://192.168.178.40')).toContain(
        '192.168.178.40',
      );
      expect(sanremoSearchCandidates(null, 'http://you.local')).toEqual([]);
      expect(sanremoSearchCandidates(null, '')).toEqual([]);
    });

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

    it('probes at most 32 addresses at a time and reports progress', async () => {
      let running = 0;
      let most = 0;
      const progress: number[] = [];
      const probe = async (ip: string) => {
        running++;
        most = Math.max(most, running);
        await new Promise((resolve) => setTimeout(resolve));
        running--;
        return ip.endsWith('.57') || ip.endsWith('.4');
      };

      const found = await scanSanremoSubnet(
        sanremoSubnetCandidates('192.168.1.23'),
        probe,
        { onProgress: (done) => progress.push(done) },
      );

      expect(SANREMO_SCAN_PARALLEL).toBe(32);
      expect(most).toBe(32);
      expect(found).toEqual(['192.168.1.4', '192.168.1.57']);
      expect(progress.length).toBe(253);
      expect(progress[252]).toBe(253);
    });

    it('stops starting probes once the search is cancelled', async () => {
      const controller = new AbortController();
      let started = 0;
      const probe = () => {
        started++;
        controller.abort();
        return Promise.resolve(false);
      };

      const found = await scanSanremoSubnet(
        sanremoSubnetCandidates('192.168.1.23'),
        probe,
        { signal: controller.signal },
      );

      expect(found).toEqual([]);
      expect(started).toBeLessThanOrEqual(32);
    });

    it('treats a failing probe as no machine', async () => {
      const found = await scanSanremoSubnet(['192.168.1.2'], () =>
        Promise.reject(new Error('boom')),
      );

      expect(found).toEqual([]);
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
