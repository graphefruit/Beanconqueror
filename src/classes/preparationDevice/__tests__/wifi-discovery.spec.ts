import {
  probeAnnounced,
  scanSubnet,
  searchCandidates,
  subnetCandidates,
  WIFI_SCAN_PARALLEL,
  WifiFinder,
} from '../wifi-discovery';

describe('Searching the Wi-Fi for a machine', () => {
  it('lists .1 to .254 without the own device', () => {
    const candidates = subnetCandidates('10.0.5.7');

    expect(candidates.length).toBe(253);
    expect(candidates[0]).toBe('10.0.5.1');
    expect(candidates).not.toContain('10.0.5.7');
    expect(candidates[candidates.length - 1]).toBe('10.0.5.254');
    expect(subnetCandidates('nonsense')).toEqual([]);
  });

  it('searches the network of the phone, else the one of the address known', () => {
    expect(searchCandidates('10.0.5.7', '').length).toBe(253);
    const known = searchCandidates(null, 'http://192.168.178.40');
    expect(known[0]).toBe('192.168.178.1');
    expect(known).toContain('192.168.178.40');
    expect(searchCandidates(null, 'http://you.local')).toEqual([]);
    expect(searchCandidates(null, '')).toEqual([]);
  });

  /** Scans 192.168.1.0/24 and collects what it reports. */
  async function scan(find: WifiFinder, controller = new AbortController()) {
    const found: string[] = [];
    const progress: number[] = [];
    await scanSubnet(subnetCandidates('192.168.1.23'), find, {
      signal: controller.signal,
      onFound: (ip, { name }) => found.push(`${ip} ${name}`),
      onProgress: (done) => progress.push(done),
    });
    return { found: found.sort(), progress };
  }

  it('asks at most 32 addresses at a time and reports machines and progress', async () => {
    let running = 0;
    let most = 0;
    const { found, progress } = await scan(async (ip) => {
      running++;
      most = Math.max(most, running);
      await new Promise((resolve) => setTimeout(resolve));
      running--;
      return ip.endsWith('.57') || ip.endsWith('.4') ? { name: 'You' } : null;
    });

    expect(WIFI_SCAN_PARALLEL).toBe(32);
    expect(most).toBe(32);
    expect(found).toEqual(['192.168.1.4 You', '192.168.1.57 You']);
    expect(progress.length).toBe(253);
    expect(progress[252]).toBe(253);
  });

  it('asks no more and reports nothing once the search is cancelled', async () => {
    const controller = new AbortController();
    let started = 0;
    const { found, progress } = await scan(() => {
      started++;
      controller.abort();
      return Promise.resolve({ name: 'You' });
    }, controller);

    expect(found).toEqual([]);
    expect(progress).toEqual([]);
    expect(started).toBeLessThanOrEqual(32);
  });

  it('treats an address that fails as no machine', async () => {
    const { found, progress } = await scan(() =>
      Promise.reject(new Error('boom')),
    );

    expect(found).toEqual([]);
    expect(progress.length).toBe(253);
  });
});

describe('Probing announced addresses', () => {
  /** Runs a search in which `ips` are announced and collects the machines reported. */
  async function search(
    ips: string[],
    find: WifiFinder,
    controller = new AbortController(),
  ) {
    const found: string[] = [];
    await probeAnnounced(
      (onAddress) => {
        ips.forEach(onAddress);
        return Promise.resolve();
      },
      find,
      {
        signal: controller.signal,
        onFound: (ip, { name }) => found.push(`${ip} ${name}`),
      },
    );
    return found;
  }

  it('probes each address once and reports only the machines', async () => {
    const find = jasmine
      .createSpy('find')
      .and.callFake((ip: string) =>
        Promise.resolve(ip.endsWith('.40') ? { name: 'Xenia' } : null),
      );

    expect(
      await search(['192.168.1.7', '192.168.1.40', '192.168.1.40'], find),
    ).toEqual(['192.168.1.40 Xenia']);
    expect(find).toHaveBeenCalledTimes(2);
  });

  it('retries a failed request only once', async () => {
    const find = jasmine
      .createSpy('find')
      .and.returnValues(
        Promise.reject(new Error('lost')),
        Promise.resolve({ name: 'Xenia' }),
      );
    expect(await search(['192.168.1.40'], find)).toEqual([
      '192.168.1.40 Xenia',
    ]);

    find.calls.reset();
    find.and.rejectWith(new Error('silent'));
    expect(await search(['192.168.1.40'], find)).toEqual([]);
    expect(find).toHaveBeenCalledTimes(2);
  });

  it('reports nothing once the search is cancelled', async () => {
    const controller = new AbortController();
    const find = jasmine.createSpy('find').and.callFake(() => {
      controller.abort();
      return Promise.resolve({ name: 'Xenia' });
    });

    expect(
      await search(['192.168.1.40', '192.168.1.41'], find, controller),
    ).toEqual([]);
    expect(find).toHaveBeenCalledTimes(1);
  });
});
