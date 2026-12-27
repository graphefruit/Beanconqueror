# Acaia Open Protocol (TypeScript)

A TypeScript implementation of Acaia's published [Open Protocol v1.0](https://github.com/acaia/AcaiaSDK/blob/0078229745e62d36adbc32174f65abb1811af2a3/protocol/acaia-open-protocol.md) (spec pinned at commit `0078229`). It covers the bytes only: no Bluetooth, no Angular, no app state. The app's Bluetooth layer moves the bytes, and this module says what they mean and what to send.

**Status: in use.** The Acaia driver, `../acaia.ts`, is built on this module: every byte it writes comes from the builders in `commands.ts`, every byte it reads goes through `ScaleDecoder`, and it takes its timings from `connection.ts`. The old `decoder.ts` is gone. The module's tests fail if the `0x33` or silent-scale bugs come back in it, and pin the ST service UUIDs. What only a driver does, writing without response (section 2.2), the connection sequence, the timer queue and the stall check, is covered by the driver's specs in `../__tests__/`.

## What's in it

| File               | Spec           | What it does                                                                                                                                                                                                                                          |
| ------------------ | -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `frame.ts`         | §3             | Message types, checksum, encoding a frame                                                                                                                                                                                                             |
| `frame-reader.ts`  | §3.2           | Turns notification chunks into frames. Only `08` and `0C` carry a length byte, `0D` is fixed at 2 bytes, and every other type is skipped by its header (this is what makes the Pyxis2 `0x33` frames harmless). Validates checksums.                   |
| `messages.ts`      | §6             | Event items (weight, timer, battery; key and ack items skipped), status messages, Pyxis2 timer messages. Weights keep the raw integer, and `formatWeight` gives an exact decimal string.                                                              |
| `models.ts`        | §2, §7         | Name → model (longest prefix, ASCII-only case folding), the per-model rules, the three service/characteristic sets including the ST `FE40` one, and `sameUuid` to match them whatever form the platform reports                                       |
| `commands.ts`      | §5             | The only commands an app may send, byte for byte. `TimerCounter` gives the per-connection timer counter.                                                                                                                                              |
| `connection.ts`    | §2.3, §4, §5.5 | Timings and helpers: MTU before notifications, identify → 150 ms → notification request, re-identify every 1 s until data arrives, lost after 5 s without a valid frame (counted from the start until the first frame), 250 ms between timer commands |
| `scale-decoder.ts` | §6.3, §6.5–6.8 | One decoder per connection. Applies the model rules: status unit offset, Cinco/Pyxis decimals from the status unit, the timer shown as zero after a reset, and the Pyxis2 timer state (forgotten after every timer command, as in Acaia's reference). |

## Using it

```ts
import {
  identifyCommand,
  isConnectionLost,
  NOTIFICATION_REQUEST_DELAY_MS,
  notificationRequestCommand,
  rulesForName,
  ScaleDecoder,
  TIMER_COMMAND_GAP_MS,
  TimerAction,
  timerCommand,
  TimerCounter,
  weightValue,
} from './open-protocol';

const rules = rulesForName(device.name);
if (rules === null) throw new Error('Not an Acaia scale');
let decoder = new ScaleDecoder(rules); // new one per connection
const timerCounter = new TimerCounter(); // new one per connection
let lastFrameAt: number | null = null;

// After connect, the MTU request and startNotification (write everything without response):
const startedAt = Date.now();
write(identifyCommand());
setTimeout(
  () => write(notificationRequestCommand()),
  NOTIFICATION_REQUEST_DELAY_MS,
);

onNotification((bytes: Uint8Array) => {
  const result = decoder.feed(bytes);
  decoder = result.decoder;
  if (result.validFrames > 0) lastFrameAt = Date.now();
  for (const reading of result.readings) {
    if (reading.kind === 'weight') setWeight(weightValue(reading));
  }
});

// Every second: if (isConnectionLost(lastFrameAt, startedAt, Date.now())) disconnect and reconnect.

function sendTimer(action: TimerAction) {
  write(timerCommand(action, timerCounter.take()));
  decoder = decoder.noteTimerCommand(action);
}

// Start. On Onyx and Pyxis2, a stopped timer ignores start: reset first. Decide when the
// start is about to be written, not when it is queued.
if (rules.hasTimer) {
  if (decoder.needsResetBeforeStart()) {
    sendTimer(TimerAction.RESET);
    setTimeout(() => sendTimer(TimerAction.START), TIMER_COMMAND_GAP_MS);
  } else {
    sendTimer(TimerAction.START);
  }
}
```

## Tests

```
ng test --browsers=ChromeHeadless --watch=false --include 'src/classes/devices/acaia/**/*.spec.ts'
```

- `__tests__/vectors.spec.ts` runs every case of Acaia's official test vectors: checksums, every command frame, frame reception including split, garbage and bad-checksum input, event items, status messages, and model names.
- `__tests__/scale-decoder.spec.ts` and `__tests__/commands-and-rules.spec.ts` cover what the vectors do not reach: decimals from the status unit, the timer after a reset, timer messages, the timer counter, interval rounding, timings, model rules and UUID matching.
- `__tests__/pyxis2-regressions.spec.ts` covers the bugs found on a real Pyxis2 in PR #1231:
  - the ST service UUIDs;
  - `0x33` frames (including one split across notifications);
  - a full captured pour (`pyxis2-pour.json`, 1386 notifications), checked weight by weight against Acaia's reference Python implementation and ending at 45.92 g (scale display 45.89 g);
  - the Pyxis2 status unit at offset 4;
  - the 5 s silent-scale rule.

  Re-adding the `0x33` length-byte bug makes three of them fail.

## Licences

The spec is CC BY 4.0. The vector files in `__tests__/vectors/` are copied unchanged from [acaia/AcaiaSDK](https://github.com/acaia/AcaiaSDK/tree/0078229745e62d36adbc32174f65abb1811af2a3/protocol/vectors) under the Apache License 2.0. As that licence asks, the same folder carries a copy of it (`__tests__/vectors/LICENSE`) and the SDK's notice (`__tests__/vectors/NOTICE`), both copied unchanged from the same commit:

> Acaia SDK
> Copyright 2026 Acaia Corp.

The code here was written from the spec, using Acaia's Python reference for behaviour.
