import { findXenia } from '../xenia-discovery';

describe('Finding a Xenia', () => {
  it('requests the status from the given address', async () => {
    const fetch = spyOn(window, 'fetch').and.resolveTo(
      Response.json({ MA_STATUS: 0 }),
    );

    expect(await findXenia('192.168.1.40')).toEqual({ name: '' });
    expect(fetch.calls.mostRecent().args[0] as string).toBe(
      'http://192.168.1.40/api/v2/status',
    );
  });

  const nonXeniaResponses: [string, () => Response][] = [
    ['another device', () => Response.json({ status: 0 })],
    ['a non-numeric status', () => Response.json({ MA_STATUS: 'on' })],
    ['an empty response', () => Response.json(null)],
    ['a router page', () => new Response('<html>MA_STATUS</html>')],
    ['a 404 response', () => Response.json({ MA_STATUS: 0 }, { status: 404 })],
  ];
  for (const [name, respond] of nonXeniaResponses) {
    it(`does not mistake ${name} for a Xenia`, async () => {
      spyOn(window, 'fetch').and.resolveTo(respond());
      expect(await findXenia('192.168.1.41')).toBeNull();
    });
  }

  it('gives up on an address whose request never completes', async () => {
    spyOn(window, 'fetch').and.returnValue(new Promise(() => undefined));
    jasmine.clock().install();
    try {
      const found = findXenia('192.168.1.42');
      jasmine.clock().tick(2500);

      await expectAsync(found).toBeRejected();
    } finally {
      jasmine.clock().uninstall();
    }
  });
});
