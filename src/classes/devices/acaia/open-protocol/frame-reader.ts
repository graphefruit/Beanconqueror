/**
 * Finds frames in the stream of bytes a scale sends (section 3.2 of the Acaia Open Protocol).
 *
 * A frame can span several notifications and one notification can hold several frames, so
 * the reader keeps the bytes that do not yet form a complete frame. The reader is a value:
 * `feed` returns a new reader and leaves the original unchanged.
 */
import {
  checksum,
  CHECKSUM_LENGTH,
  Frame,
  FRAME_HEADER,
  FRAME_OVERHEAD,
  MessageType,
  PREFIX_LENGTH,
} from './frame';

/** Why a candidate frame was rejected. */
export type FrameError = 'checksum' | 'length';

/** One thing the reader reports: a valid frame or a rejected one. */
export type FrameResult =
  | { readonly kind: 'frame'; readonly frame: Frame }
  | { readonly kind: 'error'; readonly error: FrameError };

/** The received types whose payload starts with a length byte that counts itself. */
const LENGTH_PREFIXED_TYPES: ReadonlySet<number> = new Set([
  MessageType.STATUS,
  MessageType.EVENT,
]);

/** The received types whose payload has a fixed length, without a length byte. */
const FIXED_PAYLOAD_LENGTHS: ReadonlyMap<number, number> = new Map([
  [MessageType.TIMER, 2],
]);

/** More bytes are needed; keep these. */
interface Wait {
  readonly step: 'wait';
  readonly kept: Uint8Array;
}

/** Continue with the remaining bytes, after reporting the result if there is one. */
interface Advance {
  readonly step: 'advance';
  readonly rest: Uint8Array;
  readonly result: FrameResult | null;
}

const EMPTY = new Uint8Array(0);

export class FrameReader {
  /** Bytes received so far that do not yet form a complete frame. */
  public readonly buffered: Uint8Array;

  constructor(buffered: Uint8Array = EMPTY) {
    this.buffered = buffered;
  }

  /**
   * Add received bytes and report every frame they complete, in order.
   * Use the returned reader for the next notification.
   */
  public feed(data: ArrayLike<number>): {
    reader: FrameReader;
    results: FrameResult[];
  } {
    let remaining = concat(this.buffered, data);
    const results: FrameResult[] = [];
    for (;;) {
      const step = examine(remaining);
      if (step.step === 'wait') {
        return { reader: new FrameReader(step.kept), results };
      }
      remaining = step.rest;
      if (step.result !== null) {
        results.push(step.result);
      }
    }
  }
}

/** Examine the buffered bytes once, following the steps of section 3.2. */
function examine(data: Uint8Array): Wait | Advance {
  const start = findHeader(data);
  if (start < 0) {
    // Keep a final EF: the DD can arrive in the next notification.
    const endsWithEf =
      data.length > 0 && data[data.length - 1] === FRAME_HEADER[0];
    return { step: 'wait', kept: endsWithEf ? data.slice(-1) : EMPTY };
  }
  const candidate = data.subarray(start);
  const afterHeader = candidate.subarray(FRAME_HEADER.length);
  if (afterHeader.length === 0) {
    return { step: 'wait', kept: candidate.slice() };
  }
  const type = afterHeader[0];
  let length = FIXED_PAYLOAD_LENGTHS.get(type);
  if (length === undefined) {
    if (!LENGTH_PREFIXED_TYPES.has(type)) {
      // A type an application does not receive: skip the header and resync.
      return { step: 'advance', rest: afterHeader, result: null };
    }
    if (afterHeader.length < 2) {
      return { step: 'wait', kept: candidate.slice() };
    }
    length = afterHeader[1];
    if (length === 0) {
      return {
        step: 'advance',
        rest: afterHeader,
        result: { kind: 'error', error: 'length' },
      };
    }
  }
  return complete(candidate, afterHeader, type, length);
}

/** Check the whole frame once its payload length is known. */
function complete(
  candidate: Uint8Array,
  afterHeader: Uint8Array,
  type: number,
  length: number,
): Wait | Advance {
  const total = FRAME_OVERHEAD + length;
  if (candidate.length < total) {
    return { step: 'wait', kept: candidate.slice() };
  }
  const payload = candidate.slice(PREFIX_LENGTH, PREFIX_LENGTH + length);
  const received = candidate.subarray(
    PREFIX_LENGTH + length,
    PREFIX_LENGTH + length + CHECKSUM_LENGTH,
  );
  const expected = checksum(payload);
  if (expected[0] !== received[0] || expected[1] !== received[1]) {
    return {
      step: 'advance',
      rest: afterHeader,
      result: { kind: 'error', error: 'checksum' },
    };
  }
  return {
    step: 'advance',
    rest: candidate.subarray(total),
    // Only listed types get here: examine() skips every other type.
    result: { kind: 'frame', frame: { type, payload } },
  };
}

function findHeader(data: Uint8Array): number {
  for (let index = 0; index + 1 < data.length; index++) {
    if (
      data[index] === FRAME_HEADER[0] &&
      data[index + 1] === FRAME_HEADER[1]
    ) {
      return index;
    }
  }
  return -1;
}

function concat(first: Uint8Array, second: ArrayLike<number>): Uint8Array {
  const joined = new Uint8Array(first.length + second.length);
  joined.set(first, 0);
  joined.set(second, first.length);
  return joined;
}
