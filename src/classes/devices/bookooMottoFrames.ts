/**
 * The frames that carry the messages of a Bookoo Motto 80: a head of eight
 * bytes (mark, version, then number of the message, its length and the place of
 * this part, each two bytes with the low one first) and a part of the message.
 */
const MARK = 0xa5;
const VERSION = 0x01;
const HEAD_LENGTH = 8;
/** Fits the smallest packet of Bluetooth LE, so nobody has to agree on a larger one. */
const SENT_LENGTH = 20;
const LONGEST_MESSAGE = 4096;
const LONGEST_GAP_MS = 2_000;

export function framesOf(message: Uint8Array, sequence: number): Uint8Array[] {
  const partLength = SENT_LENGTH - HEAD_LENGTH;
  const frames: Uint8Array[] = [];
  for (let offset = 0; offset < message.length; offset += partLength) {
    const part = message.subarray(offset, offset + partLength);
    const head = [sequence, message.length, offset].flatMap((value) => [
      value & 0xff,
      value >> 8,
    ]);
    frames.push(new Uint8Array([MARK, VERSION, ...head, ...part]));
  }
  return frames;
}

/** Puts the frames of the grinder together again, one message at a time. */
export class FrameReader {
  private sequence = 0;
  private length = 0;
  private received: number[] = [];
  private lastAt = 0;

  /**
   * The message once it is whole. Throws when the frame does not belong to
   * what came before; the next message is read again.
   */
  public read(frame: Uint8Array): Uint8Array | undefined {
    const now = Date.now();
    if (now - this.lastAt > LONGEST_GAP_MS) {
      this.received = [];
    }
    this.lastAt = now;
    const at = (index: number) => frame[index] | (frame[index + 1] << 8);
    const [sequence, length, offset] = [at(2), at(4), at(6)];
    if (offset === 0) {
      this.sequence = sequence;
      this.length = length;
      this.received = [];
    }
    const received = [...this.received, ...frame.subarray(HEAD_LENGTH)];
    if (
      frame.length <= HEAD_LENGTH ||
      frame[0] !== MARK ||
      frame[1] !== VERSION ||
      length > LONGEST_MESSAGE ||
      received.length > length ||
      sequence !== this.sequence ||
      length !== this.length ||
      offset !== this.received.length
    ) {
      this.received = [];
      throw new Error('A frame fits no message');
    }
    const isWhole = received.length === length;
    this.received = isWhole ? [] : received;
    return isWhole ? new Uint8Array(received) : undefined;
  }
}
