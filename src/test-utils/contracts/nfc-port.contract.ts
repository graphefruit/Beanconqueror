import type {
  NfcPort,
  NfcReadEnd,
  NfcState,
  NfcTag,
} from '../../services/ports/nfc-port';

/** Puts an NFC_PORT implementation into each situation of the contract. */
export interface NfcPortDriver {
  readonly port: NfcPort;
  setState(state: NfcState): void;
  /** NFC is switched on or off in the system while the app runs. */
  switchState(state: NfcState): void;
  /** Starting to read or write fails like the plugin with `message`. */
  failStart(message: string): void;
  failWrites(message: string): void;
  /** A tag is held to the phone. */
  present(tag: NfcTag): void;
  /** The iPhone's system sheet closes. */
  end(reason: NfcReadEnd): void;
  /** Time runs out for the tag of a write. */
  expire(): void;
  written(): readonly string[];
}

const TAG: NfcTag = {
  ndefMessage: [{ tnf: 1, type: [0x55], payload: [4, 0x61] }],
};
const LINK = 'https://beanconqueror.com/app/nfc/#3E95E1/START_BREW';

/** Lets the promises of the port run up to their next wait. */
async function settle(): Promise<void> {
  for (let i = 0; i < 5; i++) {
    await Promise.resolve();
  }
}

/** The behaviour every NFC_PORT shares, so the fake answers like the adapter. */
export function nfcPortContract(
  name: string,
  createDriver: () => NfcPortDriver,
): void {
  describe(`${name} as NFC_PORT`, () => {
    let driver: NfcPortDriver;

    beforeEach(() => {
      driver = createDriver();
    });

    stateContract(() => driver);
    readContract(() => driver);
    writeContract(() => driver);
    abortContract(() => driver);
  });
}

function stateContract(current: () => NfcPortDriver): void {
  for (const state of ['none', 'off', 'on'] as const) {
    it(`tells whether the device reads tags (${state})`, async () => {
      current().setState(state);

      expect(await current().port.state()).toBe(state);
    });
  }

  it('tells listeners when NFC is switched on or off, until they stop', async () => {
    const driver = current();
    const listener = jasmine.createSpy('listener');
    const stop = driver.port.onStateChange(listener);
    await settle();

    driver.switchState('on');
    stop();
    driver.switchState('off');

    expect(listener.calls.allArgs()).toEqual([['on']]);
  });
}

function readContract(current: () => NfcPortDriver): void {
  it('hands over every tag until reading stops', async () => {
    const driver = current();
    const onTag = jasmine.createSpy('onTag');
    const read = await driver.port.read('Hold', {
      onTag,
      onEnd: jasmine.createSpy('onEnd'),
    });
    driver.present(TAG);
    driver.present(TAG);
    if (read.ok === false) {
      fail(read.error);
      return;
    }
    await read.value();
    driver.present(TAG);

    expect(onTag.calls.allArgs()).toEqual([[TAG], [TAG]]);
  });

  it('tells why the system sheet closed', async () => {
    const driver = current();
    const onEnd = jasmine.createSpy('onEnd');
    await driver.port.read('Hold', { onTag: () => undefined, onEnd });

    driver.end('cancelled');
    driver.present(TAG);

    expect(onEnd.calls.allArgs()).toEqual([['cancelled']]);
  });

  it('returns a reading that did not start instead of throwing', async () => {
    const driver = current();
    driver.failStart('NFC is currently disabled.');
    const onTag = jasmine.createSpy('onTag');

    expect(
      await driver.port.read('Hold', { onTag, onEnd: () => undefined }),
    ).toEqual({ ok: false, error: 'NFC is currently disabled.' });
    driver.present(TAG);
    expect(onTag).not.toHaveBeenCalled();
  });
}

function writeContract(current: () => NfcPortDriver): void {
  it('writes the link on the next tag', async () => {
    const driver = current();
    const writing = driver.port.writeUri(LINK, 'Hold');
    await settle();
    driver.present(TAG);

    expect(await writing).toEqual({ ok: true, value: undefined });
    expect(driver.written()).toEqual([LINK]);
  });

  it('returns a failed write instead of throwing', async () => {
    const driver = current();
    driver.failWrites('Tag is read only.');
    const writing = driver.port.writeUri(LINK, 'Hold');
    await settle();
    driver.present(TAG);

    expect(await writing).toEqual({ ok: false, error: 'Tag is read only.' });
    expect(driver.written()).toEqual([]);
  });

  it('ends a write that the user cancels', async () => {
    const driver = current();
    const writing = driver.port.writeUri(LINK, 'Hold');
    await settle();
    driver.end('cancelled');

    expect(await writing).toEqual({ ok: false, error: 'cancelled' });
  });

  it('ends a write when no tag comes', async () => {
    jasmine.clock().install();
    try {
      const driver = current();
      const writing = driver.port.writeUri(LINK, 'Hold');
      await settle();
      driver.expire();

      expect(await writing).toEqual({ ok: false, error: 'timeout' });
    } finally {
      jasmine.clock().uninstall();
    }
  });
}

function abortContract(current: () => NfcPortDriver): void {
  it('stops a write that its caller aborts, so a later tag stays untouched', async () => {
    const driver = current();
    const abort = new AbortController();
    const writing = driver.port.writeUri(LINK, 'Hold', abort.signal);
    await settle();

    abort.abort();
    expect(await writing).toEqual({ ok: false, error: 'cancelled' });
    driver.present(TAG);
    await settle();

    expect(driver.written()).toEqual([]);
  });

  it('does not start a write that was aborted before', async () => {
    const driver = current();
    const abort = new AbortController();
    abort.abort();

    expect(await driver.port.writeUri(LINK, 'Hold', abort.signal)).toEqual({
      ok: false,
      error: 'cancelled',
    });
    driver.present(TAG);
    await settle();
    expect(driver.written()).toEqual([]);
  });
}
