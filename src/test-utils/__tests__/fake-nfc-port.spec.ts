import { nfcPortContract } from '../contracts/nfc-port.contract';
import { FakeNfcPort } from '../fake-nfc-port';

nfcPortContract('FakeNfcPort', () => {
  const port = new FakeNfcPort();
  return {
    port,
    setState: (state) => (port.current = state),
    switchState: (state) => port.switchState(state),
    failStart: (message) => (port.startError = message),
    failWrites: (message) => (port.writeError = message),
    present: (tag) => port.present(tag),
    end: (reason) => port.end(reason),
    expire: () => port.end('timeout'),
    written: () => port.written,
  };
});

describe('FakeNfcPort', () => {
  it('tells when nothing reads a presented tag', async () => {
    const port = new FakeNfcPort();

    expect(port.present({})).toBeFalse();
    await port.read('Hold', { onTag: () => undefined, onEnd: () => undefined });
    expect(port.reading).toBeTrue();
    expect(port.present({})).toBeTrue();
  });
});
