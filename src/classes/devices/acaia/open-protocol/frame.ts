/**
 * Frames, message types and the checksum of the Acaia Open Protocol (section 3).
 *
 * Spec: https://github.com/acaia/AcaiaSDK/blob/0078229745e62d36adbc32174f65abb1811af2a3/protocol/acaia-open-protocol.md
 */

/** The message types of the Acaia Open Protocol. */
export enum MessageType {
  /** Heartbeat command, application to scale. */
  HEARTBEAT = 0x00,
  /** Tare command, application to scale. */
  TARE = 0x04,
  /** Status request command, application to scale. */
  STATUS_REQUEST = 0x06,
  /** Status message, scale to application. */
  STATUS = 0x08,
  /** Identify command, application to scale. */
  IDENTIFY = 0x0b,
  /** Notification request (application to scale) and event message (scale to application). */
  EVENT = 0x0c,
  /** Timer command (application to scale) and timer message (scale to application). */
  TIMER = 0x0d,
}

/** The two bytes that begin every frame. */
export const FRAME_HEADER: readonly number[] = [0xef, 0xdd];

/** The number of checksum bytes at the end of a frame. */
export const CHECKSUM_LENGTH = 2;

/** The number of bytes before the payload: the header and the message type. */
export const PREFIX_LENGTH = FRAME_HEADER.length + 1;

/** The number of bytes in a frame besides the payload. */
export const FRAME_OVERHEAD = PREFIX_LENGTH + CHECKSUM_LENGTH;

/**
 * One protocol frame: its message type and its payload, without header or checksum.
 * The frame reader only reports the three types an application receives (08, 0C, 0D).
 */
export interface Frame {
  readonly type: MessageType;
  readonly payload: Uint8Array;
}

/**
 * The two checksum bytes of a payload (section 3): the sums of the bytes at even and at
 * odd indices, each modulo 256. The checksum covers the payload only.
 */
export function checksum(payload: ArrayLike<number>): Uint8Array {
  let even = 0;
  let odd = 0;
  for (let index = 0; index < payload.length; index++) {
    if (index % 2 === 0) {
      even = (even + payload[index]) & 0xff;
    } else {
      odd = (odd + payload[index]) & 0xff;
    }
  }
  return Uint8Array.of(even, odd);
}

/** The complete bytes of a frame, as they are written to or read from the scale. */
export function encodeFrame(frame: Frame): Uint8Array {
  const sum = checksum(frame.payload);
  const data = new Uint8Array(FRAME_OVERHEAD + frame.payload.length);
  data.set(FRAME_HEADER, 0);
  data[FRAME_HEADER.length] = frame.type;
  data.set(frame.payload, PREFIX_LENGTH);
  data.set(sum, PREFIX_LENGTH + frame.payload.length);
  return data;
}
