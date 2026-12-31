import { drainMicrotasks } from '../../../../test-utils/fake-clock';
import { SanremoApiError } from '../sanremo-api';
import {
  encodeYoumodCommand,
  encodeYoumodFinalWeight,
  encodeYoumodUpload,
  YOUMOD_BYTE_TIMEOUT_MS,
  YOUMOD_COMMAND_TIMEOUT_MS,
  YOUMOD_DISARM,
  YOUMOD_FINAL_WEIGHT_LATEST_MS,
  YOUMOD_FINAL_WEIGHT_STEP_MS,
  YOUMOD_FINAL_WEIGHT_TIMEOUT_MS,
  YOUMOD_HEARTBEAT,
  YOUMOD_HEARTBEAT_MS,
  YOUMOD_HEARTBEAT_RETRY_MS,
  YOUMOD_KNOCK_TIMEOUT_MS,
  YOUMOD_MAX_GROUP_CELSIUS,
  YOUMOD_WEIGHT_STOP,
  youmodAllowedWhileBrewing,
  youmodFinalWeightStep,
  youmodHoldStep,
  youmodKeyTeaPath,
  YoumodWriteQueue,
} from '../youmod-channel';

async function failure(run: Promise<unknown>): Promise<string> {
  try {
    await run;
  } catch (error) {
    return error instanceof SanremoApiError ? error.code : String(error);
  }
  return 'NONE';
}

describe('YOUmod command channel', () => {
  describe('commands', () => {
    it('sends 244, the command and its value', () => {
      expect(encodeYoumodCommand({ kind: 'eco', mode: 'coffeeEco' })).toEqual([
        244, 1, 2,
      ]);
      expect(encodeYoumodCommand({ kind: 'eco', mode: 'ready' })).toEqual([
        244, 1, 0,
      ]);
      expect(encodeYoumodCommand({ kind: 'brewSlot', slot: 12 })).toEqual([
        244, 2, 12,
      ]);
      expect(encodeYoumodCommand({ kind: 'stop' })).toEqual([244, 3, 1]);
      expect(
        encodeYoumodCommand({ kind: 'coffeeTemperature', celsius: 93.5 }),
      ).toEqual([244, 4, 135]);
      expect(
        encodeYoumodCommand({ kind: 'groupTemperature', celsius: 92 }),
      ).toEqual([244, 5, 120]);
      expect(encodeYoumodCommand({ kind: 'deckLights', percent: 25 })).toEqual([
        244, 7, 25,
      ]);
      expect(encodeYoumodCommand({ kind: 'backflush' })).toEqual([244, 8, 1]);
      expect(encodeYoumodCommand({ kind: 'purge', seconds: 3 })).toEqual([
        244, 9, 30,
      ]);
    });

    it('refuses a value outside the range of its command instead of cutting it', () => {
      const refused = [
        { kind: 'brewSlot', slot: 28 },
        { kind: 'brewSlot', slot: -1 },
        { kind: 'brewSlot', slot: 1.5 },
        { kind: 'coffeeTemperature', celsius: 120 },
        { kind: 'coffeeTemperature', celsius: 70 },
        { kind: 'coffeeTemperature', celsius: NaN },
        { kind: 'deckLights', percent: 150 },
        { kind: 'purge', seconds: 0.2 },
        { kind: 'purge', seconds: 30 },
      ] as const;

      for (const command of refused) {
        expect(() => encodeYoumodCommand(command))
          .withContext(JSON.stringify(command))
          .toThrowMatching(
            (error) =>
              error instanceof SanremoApiError && error.code === 'OUT_OF_RANGE',
          );
      }
      expect(encodeYoumodCommand({ kind: 'brewSlot', slot: 27 })).toEqual([
        244, 2, 27,
      ]);
      expect(
        encodeYoumodCommand({ kind: 'coffeeTemperature', celsius: 100 }),
      ).toEqual([244, 4, 200]);
      expect(encodeYoumodCommand({ kind: 'purge', seconds: 1 })).toEqual([
        244, 9, 10,
      ]);
    });

    it('keeps the group below the values that start an upload', () => {
      expect(YOUMOD_MAX_GROUP_CELSIUS).toBe(104);
      expect(
        encodeYoumodCommand({ kind: 'groupTemperature', celsius: 104 }),
      ).toEqual([244, 5, 240]);
      expect(() =>
        encodeYoumodCommand({ kind: 'groupTemperature', celsius: 104.1 }),
      ).toThrowError(SanremoApiError);
      expect(() =>
        encodeYoumodCommand({ kind: 'groupTemperature', celsius: 105 }),
      ).toThrowError(SanremoApiError);
    });

    it('allows only the stop during a shot', () => {
      expect(youmodAllowedWhileBrewing({ kind: 'stop' })).toBeTrue();
      expect(
        youmodAllowedWhileBrewing({ kind: 'brewSlot', slot: 1 }),
      ).toBeFalse();
      expect(
        youmodAllowedWhileBrewing({ kind: 'purge', seconds: 3 }),
      ).toBeFalse();
    });

    it('writes through the tea dose', () => {
      expect(youmodKeyTeaPath(244)).toBe('/api/doses/keyTea/244');
    });
  });

  describe('upload', () => {
    it('knocks, sends 256 bytes with escapes and commits the slot', () => {
      const image = new Uint8Array(256);
      image[0] = 0x56;
      image[3] = 245;
      image[255] = 240;

      const values = encodeYoumodUpload(image, 11);

      expect(values.slice(0, 3)).toEqual([241, 242, 243]);
      expect(values.slice(3, 8)).toEqual([0x56, 0, 0, 240, 5]);
      expect(values.slice(-3)).toEqual([240, 0, 11]);
      expect(values.length).toBe(3 + 256 + 2 + 1);
      expect(values.every((value) => value >= 0 && value <= 243)).toBeTrue();
    });

    it('allows only slots 0 to 15 and a full image', () => {
      const image = new Uint8Array(256);
      expect(() => encodeYoumodUpload(image, 16)).toThrowError(SanremoApiError);
      expect(() => encodeYoumodUpload(image, -1)).toThrowError(SanremoApiError);
      expect(() => encodeYoumodUpload(image, 1.5)).toThrowError(
        SanremoApiError,
      );
      expect(() => encodeYoumodUpload(image.slice(0, 56), 1)).toThrowError(
        SanremoApiError,
      );
    });
  });

  describe('one queue for all writes', () => {
    let written: [number, number][];
    let brewing: boolean;
    let gates: (() => void)[];
    let slow: boolean;
    let queue: YoumodWriteQueue;

    beforeEach(() => {
      written = [];
      brewing = false;
      gates = [];
      slow = false;
      queue = new YoumodWriteQueue({
        write: (value, timeoutMs) => {
          written.push([value, timeoutMs]);
          return slow
            ? new Promise<void>((resolve) => gates.push(resolve))
            : Promise.resolve();
        },
        isBrewing: () => brewing,
      });
    });

    async function release(count: number) {
      for (let i = 0; i < count; i++) {
        await drainMicrotasks();
        gates.shift()?.();
      }
      await drainMicrotasks();
    }

    it('sends the three values of a command in order', async () => {
      await queue.command({ kind: 'deckLights', percent: 50 });

      expect(written).toEqual([
        [244, YOUMOD_COMMAND_TIMEOUT_MS],
        [7, YOUMOD_COMMAND_TIMEOUT_MS],
        [50, YOUMOD_COMMAND_TIMEOUT_MS],
      ]);
    });

    it('never mixes two commands', async () => {
      slow = true;
      const first = queue.command({ kind: 'deckLights', percent: 50 });
      const second = queue.command({ kind: 'eco', mode: 'lowReady' });

      await release(6);
      await Promise.all([first, second]);

      expect(written.map(([value]) => value)).toEqual([244, 7, 50, 244, 1, 1]);
    });

    it('sends only the stop during a shot, checked when it is sent', async () => {
      brewing = true;

      expect(await failure(queue.command({ kind: 'backflush' }))).toBe(
        'BREWING',
      );
      expect(written).toEqual([]);
      await queue.command({ kind: 'stop' });
      expect(written.map(([value]) => value)).toEqual([244, 3, 1]);
    });

    it('goes on after a failed command', async () => {
      const failing = new YoumodWriteQueue({
        write: (value) =>
          value === 7
            ? Promise.reject(new Error('timeout'))
            : Promise.resolve(),
        isBrewing: () => false,
      });

      expect(
        await failure(failing.command({ kind: 'deckLights', percent: 5 })),
      ).toBe('Error: timeout');
      await expectAsync(failing.command({ kind: 'stop' })).toBeResolved();
    });

    it('uploads with short timeouts for the knock and reports progress', async () => {
      const progress: number[] = [];
      const image = new Uint8Array(256);

      await queue.upload(image, 12, {
        onProgress: (sent, total) => progress.push(sent / total),
      });

      expect(written.length).toBe(260);
      expect(written.slice(0, 3)).toEqual([
        [241, YOUMOD_KNOCK_TIMEOUT_MS],
        [242, YOUMOD_KNOCK_TIMEOUT_MS],
        [243, YOUMOD_KNOCK_TIMEOUT_MS],
      ]);
      expect(written[3]).toEqual([0, YOUMOD_BYTE_TIMEOUT_MS]);
      expect(written[259]).toEqual([12, YOUMOD_BYTE_TIMEOUT_MS]);
      expect(progress.length).toBe(260);
      expect(progress[259]).toBe(1);
      expect(queue.isUploading()).toBeFalse();
    });

    it('locks every other command during an upload except the stop', async () => {
      slow = true;
      const upload = queue.upload(new Uint8Array(256), 12);
      expect(queue.isUploading()).toBeTrue();

      expect(await failure(queue.command({ kind: 'backflush' }))).toBe(
        'UPLOAD_RUNNING',
      );
      expect(await failure(queue.upload(new Uint8Array(256), 13))).toBe(
        'UPLOAD_RUNNING',
      );
      const stop = queue.command({ kind: 'stop' });

      await release(263);
      await upload;
      await stop;

      expect(written.slice(-3).map(([value]) => value)).toEqual([244, 3, 1]);
      expect(written.length).toBe(263);
    });

    it('stops the upload when a shot starts or it is cancelled', async () => {
      const controller = new AbortController();
      slow = true;
      const cancelled = failure(
        queue.upload(new Uint8Array(256), 12, { signal: controller.signal }),
      );
      await release(10);
      controller.abort();
      await release(1);
      expect(await cancelled).toBe('ABORTED');
      expect(queue.isUploading()).toBeFalse();
      const sent = written.length;
      expect(sent).toBeLessThan(15);

      slow = false;
      brewing = true;
      expect(await failure(queue.upload(new Uint8Array(256), 12))).toBe(
        'BREWING',
      );
      expect(written.length).toBe(sent);
    });

    it('waits for a running command before it uploads', async () => {
      slow = true;
      const command = queue.command({ kind: 'deckLights', percent: 50 });
      const upload = queue.upload(new Uint8Array(256), 12);

      await release(263);
      await Promise.all([command, upload]);

      expect(written.slice(0, 4).map(([value]) => value)).toEqual([
        244, 7, 50, 241,
      ]);
    });

    it('sends the weight stop as the single value 245, also during a shot', async () => {
      brewing = true;
      await queue.weightStop();
      expect(written).toEqual([
        [YOUMOD_WEIGHT_STOP, YOUMOD_COMMAND_TIMEOUT_MS],
      ]);
      expect(YOUMOD_WEIGHT_STOP).toBe(245);
    });

    it('sends the weight stop ahead of waiting commands, after the running one', async () => {
      slow = true;
      const running = queue.command({ kind: 'deckLights', percent: 50 });
      const waiting = queue.command({ kind: 'eco', mode: 'lowReady' });
      const beat = queue.heartbeat(true);
      await release(1);
      const stop = queue.weightStop();

      await release(8);
      await Promise.all([running, waiting, beat, stop]);

      // A 245 inside the 244 sequence would be read as its command or value.
      expect(written.map(([value]) => value)).toEqual([
        244, 7, 50, 245, 244, 1, 1, 246,
      ]);
    });

    it('sends cmd 3 ahead of waiting commands too', async () => {
      slow = true;
      const running = queue.command({ kind: 'deckLights', percent: 50 });
      const waiting = queue.command({ kind: 'eco', mode: 'lowReady' });
      const stop = queue.command({ kind: 'stop' });

      await release(9);
      await Promise.all([running, waiting, stop]);

      expect(written.map(([value]) => value)).toEqual([
        244, 7, 50, 244, 3, 1, 244, 1, 1,
      ]);
    });

    it('keeps two stops in the order they were asked for', async () => {
      slow = true;
      const running = queue.command({ kind: 'deckLights', percent: 50 });
      const first = queue.weightStop();
      const second = queue.command({ kind: 'stop' });

      await release(7);
      await Promise.all([running, first, second]);

      expect(written.map(([value]) => value)).toEqual([
        244, 7, 50, 245, 244, 3, 1,
      ]);
    });

    it('sends 245 once more after a failure, as it does not toggle', async () => {
      let fails = 1;
      const flaky = new YoumodWriteQueue({
        write: (value) => {
          written.push([value, YOUMOD_COMMAND_TIMEOUT_MS]);
          return fails-- > 0
            ? Promise.reject(new SanremoApiError('UNREACHABLE'))
            : Promise.resolve();
        },
        isBrewing: () => true,
      });

      await flaky.weightStop();
      expect(written.map(([value]) => value)).toEqual([245, 245]);

      fails = 2;
      written = [];
      expect(await failure(flaky.weightStop())).toBe('UNREACHABLE');
      expect(written.map(([value]) => value)).toEqual([245, 245]);
    });

    it('waits for a running upload before the weight stop', async () => {
      slow = true;
      const upload = queue.upload(new Uint8Array(256), 12);
      await release(2);
      const stop = queue.weightStop();

      await release(261);
      await Promise.all([upload, stop]);

      expect(written.length).toBe(261);
      expect(written[260][0]).toBe(245);
    });

    it('sends the heartbeat as the single value 246 and the disarm as 0, only while idle', async () => {
      await queue.heartbeat(true);
      await queue.heartbeat(false);
      expect(written).toEqual([
        [YOUMOD_HEARTBEAT, YOUMOD_COMMAND_TIMEOUT_MS],
        [YOUMOD_DISARM, YOUMOD_COMMAND_TIMEOUT_MS],
      ]);
      expect(YOUMOD_HEARTBEAT).toBe(246);
      expect(YOUMOD_DISARM).toBe(0);

      brewing = true;
      expect(await failure(queue.heartbeat(true))).toBe('BREWING');
      expect(await failure(queue.heartbeat(false))).toBe('BREWING');
      expect(written.length).toBe(2);
    });

    it('sends no final weight during a shot, checked when it is sent', async () => {
      brewing = true;
      expect(await failure(queue.finalWeight(36))).toBe('BREWING');
      expect(written).toEqual([]);
    });

    it('sends no final weight during an upload and none out of range', async () => {
      expect(await failure(queue.finalWeight(4.9))).toBe('OUT_OF_RANGE');
      slow = true;
      const upload = queue.upload(new Uint8Array(256), 12);
      expect(await failure(queue.finalWeight(36))).toBe('UPLOAD_RUNNING');
      await release(260);
      await upload;
      expect(written.some(([value]) => value === 13)).toBeFalse();
    });
  });

  describe('the final weight', () => {
    it('sends 244, 13, hundreds of tenths + 1, then 244, 14, the rest + 1', () => {
      expect(encodeYoumodFinalWeight(36)).toEqual([244, 13, 4, 244, 14, 61]);
      expect(encodeYoumodFinalWeight(5)).toEqual([244, 13, 1, 244, 14, 51]);
      expect(encodeYoumodFinalWeight(199.9)).toEqual([
        244, 13, 20, 244, 14, 100,
      ]);
      expect(encodeYoumodFinalWeight(42.04)).toEqual([244, 13, 5, 244, 14, 21]);
      expect(encodeYoumodFinalWeight(4.96)).toEqual([244, 13, 1, 244, 14, 51]);
    });

    it('refuses a cup weight outside 5.0 to 199.9 g', () => {
      for (const grams of [4.9, 4.94, 199.96, 250, -1, NaN, Infinity]) {
        let code = 'NONE';
        try {
          encodeYoumodFinalWeight(grams);
        } catch (error) {
          code = (error as SanremoApiError).code;
        }
        expect(code).withContext(String(grams)).toBe('OUT_OF_RANGE');
      }
    });

    describe('paced', () => {
      beforeEach(() => {
        jasmine.clock().install();
        jasmine.clock().mockDate(new Date(2026, 11, 10, 8, 0, 0));
      });
      afterEach(() => jasmine.clock().uninstall());

      async function settle() {
        for (let i = 0; i < 10; i++) {
          await Promise.resolve();
        }
      }

      it('leaves 450 ms between the starts of two values', async () => {
        expect(YOUMOD_FINAL_WEIGHT_STEP_MS).toBe(450);
        expect(YOUMOD_FINAL_WEIGHT_TIMEOUT_MS).toBe(1500);
        const at: number[] = [];
        const queue = new YoumodWriteQueue({
          write: () => {
            at.push(Date.now());
            return Promise.resolve();
          },
          isBrewing: () => false,
        });
        let done = false;
        void queue.finalWeight(36).then(() => (done = true));
        for (let i = 0; i < 6; i++) {
          await settle();
          jasmine.clock().tick(YOUMOD_FINAL_WEIGHT_STEP_MS);
        }
        await settle();
        expect(done).toBeTrue();
        expect(at.length).toBe(6);
        expect(at.slice(1).map((t, i) => t - at[i])).toEqual(
          Array(5).fill(YOUMOD_FINAL_WEIGHT_STEP_MS),
        );
      });

      async function run(job: Promise<void>) {
        let failed = 'NONE';
        const done = failure(job).then((code) => (failed = code));
        for (let i = 0; i < 8; i++) {
          await settle();
          jasmine.clock().tick(YOUMOD_FINAL_WEIGHT_STEP_MS);
        }
        await done;
        return failed;
      }

      it('sends the six values as one job, a heartbeat asked meanwhile only afterwards', async () => {
        const written: [number, number][] = [];
        const queue = new YoumodWriteQueue({
          write: (value, timeoutMs) => {
            written.push([value, timeoutMs]);
            return Promise.resolve();
          },
          isBrewing: () => false,
        });
        const job = queue.finalWeight(36);
        await settle();
        const heartbeat = queue.heartbeat(true);
        expect(await run(job)).toBe('NONE');
        await heartbeat;
        expect(written).toEqual([
          ...[244, 13, 4, 244, 14, 61].map(
            (value) =>
              [value, YOUMOD_FINAL_WEIGHT_TIMEOUT_MS] as [number, number],
          ),
          [246, YOUMOD_COMMAND_TIMEOUT_MS],
        ]);
      });

      it('stops before the next value once a new shot runs, so no half command goes out during it', async () => {
        const written: number[] = [];
        const queue = new YoumodWriteQueue({
          write: (value) => {
            written.push(value);
            return Promise.resolve();
          },
          isBrewing: () => written.length >= 3,
        });
        expect(await run(queue.finalWeight(36))).toBe('BREWING');
        expect(written).toEqual([244, 13, 4]);
      });

      it('stops at the first value the machine did not take', async () => {
        const written: number[] = [];
        const queue = new YoumodWriteQueue({
          write: (value) => {
            written.push(value);
            return value === 13
              ? Promise.reject(new Error('timeout'))
              : Promise.resolve();
          },
          isBrewing: () => false,
        });
        expect(await run(queue.finalWeight(36))).toBe('Error: timeout');
        expect(written).toEqual([244, 13]);
      });
    });

    it('is sent once the shot BeanConqueror ended shows its end, on Power rev 158 and newer', () => {
      const ended = {
        powerRev: 158,
        brewing: false,
        newShot: false,
        sinceEndMs: 300,
      };
      expect(youmodFinalWeightStep(ended)).toBe('send');
      expect(youmodFinalWeightStep({ ...ended, brewing: true })).toBe('wait');
      // Revision not reported yet: the tags come back once the machine is idle.
      expect(youmodFinalWeightStep({ ...ended, powerRev: undefined })).toBe(
        'wait',
      );
      expect(youmodFinalWeightStep({ ...ended, powerRev: 157 })).toBe(
        'oldFirmware',
      );
    });

    it('is dropped when a new shot runs or the shot ended more than 25 s ago', () => {
      expect(YOUMOD_FINAL_WEIGHT_LATEST_MS).toBe(25000);
      const ended = {
        powerRev: 158,
        brewing: false,
        newShot: false,
        sinceEndMs: 25000,
      };
      expect(youmodFinalWeightStep(ended)).toBe('send');
      expect(youmodFinalWeightStep({ ...ended, sinceEndMs: 25001 })).toBe(
        'tooLate',
      );
      expect(
        youmodFinalWeightStep({ ...ended, sinceEndMs: 25001, brewing: true }),
      ).toBe('tooLate');
      expect(
        youmodFinalWeightStep({ ...ended, newShot: true, brewing: true }),
      ).toBe('newShot');
    });
  });

  describe('the heartbeat', () => {
    const idle = {
      held: true,
      armable: true,
      brewing: false,
      uploading: false,
      sending: false,
      armedOnMachine: false,
      sinceLastMs: undefined as number | undefined,
      lastFailed: false,
    };

    it('is due at once when the app starts to hold the target', () => {
      expect(youmodHoldStep(idle)).toBe('heartbeat');
    });

    it('is due again 8 s after the last one, 2 s after a failed one', () => {
      expect(YOUMOD_HEARTBEAT_MS).toBe(8000);
      expect(YOUMOD_HEARTBEAT_RETRY_MS).toBe(2000);
      const armed = { ...idle, armedOnMachine: true };
      expect(youmodHoldStep({ ...armed, sinceLastMs: 7999 })).toBe('none');
      expect(youmodHoldStep({ ...armed, sinceLastMs: 8000 })).toBe('heartbeat');
      expect(
        youmodHoldStep({ ...armed, sinceLastMs: 1999, lastFailed: true }),
      ).toBe('none');
      expect(
        youmodHoldStep({ ...armed, sinceLastMs: 2000, lastFailed: true }),
      ).toBe('heartbeat');
    });

    it('is never due without Power rev 156, where keyTea may be the tea dose', () => {
      expect(youmodHoldStep({ ...idle, armable: false })).toBe('none');
      expect(
        youmodHoldStep({
          ...idle,
          armable: false,
          held: false,
          armedOnMachine: true,
        }),
      ).toBe('none');
    });

    it('waits during a shot, an upload and while one is on its way', () => {
      expect(youmodHoldStep({ ...idle, brewing: true })).toBe('none');
      expect(youmodHoldStep({ ...idle, uploading: true })).toBe('none');
      expect(youmodHoldStep({ ...idle, sending: true })).toBe('none');
    });

    it('disarms with 0 once nothing holds the target any more, only while idle', () => {
      const letGo = { ...idle, held: false, armedOnMachine: true };
      expect(youmodHoldStep(letGo)).toBe('disarm');
      // After the write on its way, so a 0 that failed is tried again without piling up.
      expect(youmodHoldStep({ ...letGo, sending: true })).toBe('none');
      expect(youmodHoldStep({ ...letGo, brewing: true })).toBe('none');
      expect(youmodHoldStep({ ...letGo, uploading: true })).toBe('none');
      expect(youmodHoldStep({ ...letGo, armedOnMachine: false })).toBe('none');
    });
  });
});
