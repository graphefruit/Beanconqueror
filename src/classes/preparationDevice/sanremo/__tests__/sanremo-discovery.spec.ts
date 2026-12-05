import {
  discoverSanremoByUdp,
  isSanremoProbeHit,
  probeSanremoHost,
  SANREMO_DISCOVER_MESSAGE,
  SANREMO_DISCOVER_PORT,
  SANREMO_SCAN_PARALLEL,
  sanremoBroadcastAddress,
  sanremoDiscoverHit,
  sanremoSubnetCandidates,
  scanSanremoSubnet,
} from '../sanremo-discovery';

describe('Finding a Sanremo YOU', () => {
  describe('UDP ###discover', () => {
    it('sends to .255 of the own network on port 1025', () => {
      expect(SANREMO_DISCOVER_MESSAGE).toBe('###discover');
      expect(SANREMO_DISCOVER_PORT).toBe(1025);
      expect(sanremoBroadcastAddress('192.168.178.23')).toBe('192.168.178.255');
      expect(sanremoBroadcastAddress('192.168.178')).toBeNull();
      expect(sanremoBroadcastAddress('192.168.300.2')).toBeNull();
      expect(sanremoBroadcastAddress('fe80::1')).toBeNull();
    });

    it('takes the sender of a reply as candidate and only a name from it', () => {
      expect(
        sanremoDiscoverHit({
          address: '192.168.178.40',
          message: JSON.stringify({
            name: 'Kitchen',
            mac: '5CCF7F8DAA59',
            serialNumber: 'SN-1',
          }),
        }),
      ).toEqual({ ip: '192.168.178.40', name: 'Kitchen' });
      expect(
        sanremoDiscoverHit({ address: '192.168.178.41', message: 'YOU' }),
      ).toEqual({ ip: '192.168.178.41', name: '' });
      expect(
        sanremoDiscoverHit({
          address: '192.168.178.42',
          message: '{"name":7}',
        }),
      ).toEqual({ ip: '192.168.178.42', name: '' });
      expect(sanremoDiscoverHit({ address: 'nope', message: '' })).toBeNull();
    });

    it('asks the transport, keeps each machine once and in address order', async () => {
      const transport = {
        broadcast: jasmine.createSpy('broadcast').and.resolveTo([
          { address: '192.168.1.57', message: '{"name":"Bar"}' },
          { address: '192.168.1.40', message: 'x' },
          { address: '192.168.1.57', message: 'again' },
          { address: 'garbage', message: 'x' },
        ]),
      };

      const hits = await discoverSanremoByUdp(transport, '192.168.1.23', 1500);

      expect(transport.broadcast).toHaveBeenCalledOnceWith(
        '192.168.1.255',
        1025,
        '###discover',
        1500,
      );
      expect(hits).toEqual([
        { ip: '192.168.1.40', name: '' },
        { ip: '192.168.1.57', name: 'Bar' },
      ]);
    });

    it('finds nothing without an own IPv4 address', async () => {
      const transport = { broadcast: jasmine.createSpy('broadcast') };

      expect(await discoverSanremoByUdp(transport, '', 1500)).toEqual([]);
      expect(transport.broadcast).not.toHaveBeenCalled();
    });
  });

  describe('HTTP search in the /24 network', () => {
    it('lists .1 to .254 without the own device', () => {
      const candidates = sanremoSubnetCandidates('10.0.5.7');

      expect(candidates.length).toBe(253);
      expect(candidates[0]).toBe('10.0.5.1');
      expect(candidates).not.toContain('10.0.5.7');
      expect(candidates[candidates.length - 1]).toBe('10.0.5.254');
      expect(sanremoSubnetCandidates('nonsense')).toEqual([]);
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
});
