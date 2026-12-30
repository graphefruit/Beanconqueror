import { findMeticulous } from '../meticulous-discovery';

describe('Finding a Meticulous', () => {
  /** What GET /api/v1/machine sends, shortened. */
  const machine = {
    name: 'MeticulousFierceFox',
    hostname: 'meticulousFierceFox-1234',
    serial: '1234',
    software_version: '1.0.0',
  };

  it('asks the address for its machine and takes the name alone', async () => {
    const fetch = spyOn(window, 'fetch').and.resolveTo(Response.json(machine));

    expect(await findMeticulous('192.168.1.40')).toEqual({
      name: 'MeticulousFierceFox',
    });
    expect(fetch.calls.mostRecent().args[0] as string).toBe(
      'http://192.168.1.40/api/v1/machine',
    );
  });

  const others: [string, () => Response][] = [
    ['another device', () => Response.json({ name: 'Printer', serial: '1' })],
    [
      'a namesake without a serial number',
      () => Response.json({ name: 'Meticulous' }),
    ],
    ['a device without a name', () => Response.json({ serial: '1' })],
    ['a router page', () => new Response('<html>Meticulous</html>')],
    ['an error', () => Response.json(machine, { status: 404 })],
  ];
  for (const [name, answer] of others) {
    it(`does not take ${name} for one`, async () => {
      spyOn(window, 'fetch').and.resolveTo(answer());
      expect(await findMeticulous('192.168.1.41')).toBeNull();
    });
  }

  it('gives up an address whose request never ends', async () => {
    spyOn(window, 'fetch').and.returnValue(new Promise(() => undefined));
    jasmine.clock().install();
    try {
      const found = findMeticulous('192.168.1.42');
      jasmine.clock().tick(2500);

      await expectAsync(found).toBeRejected();
    } finally {
      jasmine.clock().uninstall();
    }
  });
});
