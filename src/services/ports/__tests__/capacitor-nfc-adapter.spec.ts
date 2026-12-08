import { TestBed } from '@angular/core/testing';

import type { PluginListenerHandle } from '@capacitor/core';
import type {
  NfcEvent,
  NfcSessionEndEvent,
  NfcStateChangeEvent,
  NfcStatus,
  StartScanningOptions,
  WriteTagOptions,
} from '@capgo/capacitor-nfc';

import { nfcPortContract } from '../../../test-utils/contracts/nfc-port.contract';
import {
  CapacitorNfcAdapter,
  NfcPlugin,
  WRITE_TIMEOUT_MS,
} from '../capacitor-nfc-adapter';
import { NFC_PORT, NfcTag } from '../nfc-port';

type Listener = (event: never) => void;

/** @capgo/capacitor-nfc as it answers on a device. */
class PluginStub implements NfcPlugin {
  public supported = true;
  public status: NfcStatus = 'NFC_OK';
  public startError: Error | undefined;
  public writeError: Error | undefined;
  /** The browser refuses listeners. */
  public refuseListeners = false;
  public readonly starts: StartScanningOptions[] = [];
  public readonly writes: WriteTagOptions[] = [];
  public stops = 0;
  public settings = 0;
  public readonly listeners = new Map<string, Listener>();

  public isSupported() {
    return Promise.resolve({ supported: this.supported });
  }

  public getStatus() {
    return Promise.resolve({ status: this.status });
  }

  public startScanning(options?: StartScanningOptions) {
    this.starts.push(options ?? {});
    return this.startError
      ? Promise.reject(this.startError)
      : Promise.resolve();
  }

  public stopScanning() {
    this.stops++;
    return Promise.resolve();
  }

  public write(options: WriteTagOptions) {
    if (this.writeError) {
      return Promise.reject(this.writeError);
    }
    this.writes.push(options);
    return Promise.resolve();
  }

  public showSettings() {
    this.settings++;
    return Promise.resolve();
  }

  public addListener(
    eventName: 'nfcEvent',
    listener: (event: NfcEvent) => void,
  ): Promise<PluginListenerHandle>;
  public addListener(
    eventName:
      | 'tagDiscovered'
      | 'ndefDiscovered'
      | 'ndefMimeDiscovered'
      | 'ndefFormatableDiscovered',
    listener: (event: NfcEvent) => void,
  ): Promise<PluginListenerHandle>;
  public addListener(
    eventName: 'nfcStateChange',
    listener: (event: NfcStateChangeEvent) => void,
  ): Promise<PluginListenerHandle>;
  public addListener(
    eventName: 'nfcSessionEnd',
    listener: (event: NfcSessionEndEvent) => void,
  ): Promise<PluginListenerHandle>;
  public addListener(
    eventName: string,
    listener: Listener,
  ): Promise<PluginListenerHandle> {
    if (this.refuseListeners) {
      return Promise.reject(new Error('not available in a browser'));
    }
    this.listeners.set(eventName, listener);
    return Promise.resolve({ remove: () => Promise.resolve() });
  }

  public emit(eventName: string, event: unknown): void {
    (this.listeners.get(eventName) as ((event: unknown) => void) | undefined)?.(
      event,
    );
  }
}

const REASONS = {
  cancelled: 'userCancelled',
  timeout: 'sessionTimeout',
  failed: 'invalidated',
} as const;

nfcPortContract('CapacitorNfcAdapter', () => {
  const plugin = new PluginStub();
  return {
    port: new CapacitorNfcAdapter(plugin),
    setState: (state) => {
      plugin.supported = state !== 'none';
      plugin.status = state === 'off' ? 'NFC_DISABLED' : 'NFC_OK';
    },
    switchState: (state) =>
      plugin.emit('nfcStateChange', {
        status: state === 'off' ? 'NFC_DISABLED' : 'NFC_OK',
        enabled: state === 'on',
      }),
    failStart: (message) => (plugin.startError = new Error(message)),
    failWrites: (message) => (plugin.writeError = new Error(message)),
    present: (tag) => plugin.emit('nfcEvent', { type: 'ndef', tag }),
    end: (reason) => plugin.emit('nfcSessionEnd', { reason: REASONS[reason] }),
    expire: () => jasmine.clock().tick(WRITE_TIMEOUT_MS),
    written: () =>
      plugin.writes.map(({ records }) =>
        new TextDecoder().decode(Uint8Array.from(records[0].payload.slice(1))),
      ),
  };
});

describe('CapacitorNfcAdapter', () => {
  let plugin: PluginStub;
  let adapter: CapacitorNfcAdapter;
  const TAG: NfcTag = { ndefMessage: [] };

  beforeEach(() => {
    plugin = new PluginStub();
    adapter = new CapacitorNfcAdapter(plugin);
  });

  it('reads no tags in the browser', async () => {
    plugin.supported = false;
    plugin.refuseListeners = true;

    expect(await adapter.state()).toBe('none');
    expect(adapter.onStateChange(() => undefined)).toEqual(
      jasmine.any(Function),
    );
  });

  it('calls a failing plugin no NFC', async () => {
    spyOn(plugin, 'isSupported').and.rejectWith(new Error('UNIMPLEMENTED'));

    expect(await adapter.state()).toBe('none');
  });

  it('opens the system sheet of the iPhone with the prompt and closes it after the first tag', async () => {
    await adapter.read('Hold the top of your iPhone near the tag.', {
      onTag: () => undefined,
      onEnd: () => undefined,
    });

    expect(plugin.starts).toEqual([
      {
        alertMessage: 'Hold the top of your iPhone near the tag.',
        invalidateAfterFirstRead: true,
      },
    ]);
  });

  it('keeps its listeners, so an old tag never reaches the next reading', async () => {
    const first = jasmine.createSpy('first');
    const read = await adapter.read('Hold', {
      onTag: first,
      onEnd: () => undefined,
    });
    if (read.ok) {
      await read.value();
    }
    // Read after the page closed: the plugin would keep it for a new listener.
    plugin.emit('nfcEvent', { type: 'ndef', tag: TAG });
    const second = jasmine.createSpy('second');
    await adapter.read('Hold', { onTag: second, onEnd: () => undefined });

    expect(plugin.listeners.size).toBe(3);
    expect(first).not.toHaveBeenCalled();
    expect(second).not.toHaveBeenCalled();
    expect(plugin.stops).toBe(1);
  });

  it('stops reading once only', async () => {
    const read = await adapter.read('Hold', {
      onTag: () => undefined,
      onEnd: () => undefined,
    });
    if (read.ok) {
      await read.value();
      await read.value();
    }

    expect(plugin.stops).toBe(1);
  });

  it('writes the link as a URI record and keeps the sheet open until then', async () => {
    const writing = adapter.writeUri(
      'https://beanconqueror.com/app/nfc/#A/B',
      'Hold',
    );
    for (let i = 0; i < 10; i++) {
      await Promise.resolve();
    }
    plugin.emit('nfcEvent', { type: 'ndef', tag: TAG });
    // Android hands over the tag again while it stays in the field.
    plugin.emit('nfcEvent', { type: 'ndef', tag: TAG });

    expect(await writing).toEqual({ ok: true, value: undefined });
    expect(plugin.starts).toEqual([
      { alertMessage: 'Hold', invalidateAfterFirstRead: false },
    ]);
    expect(plugin.writes.length).toBe(1);
    expect(plugin.writes[0].records[0]).toEqual(
      jasmine.objectContaining({ tnf: 1, type: [0x55], id: [] }),
    );
    expect(plugin.stops).toBe(1);
  });

  it('ends the reader mode of an aborted write', async () => {
    const abort = new AbortController();
    const writing = adapter.writeUri(
      'https://beanconqueror.com/app/nfc/#A/B',
      'Hold',
      abort.signal,
    );
    for (let i = 0; i < 10; i++) {
      await Promise.resolve();
    }

    abort.abort();
    await writing;

    expect(plugin.stops).toBe(1);
  });

  it('opens the settings and reports when it cannot', async () => {
    expect(await adapter.openSettings()).toEqual({
      ok: true,
      value: undefined,
    });
    spyOn(plugin, 'showSettings').and.rejectWith(
      new Error('Unable to open NFC settings on this device.'),
    );

    expect(await adapter.openSettings()).toEqual({
      ok: false,
      error: 'Unable to open NFC settings on this device.',
    });
  });

  it('is the NFC_PORT of the app', () => {
    expect(TestBed.inject(NFC_PORT)).toEqual(jasmine.any(CapacitorNfcAdapter));
  });
});
