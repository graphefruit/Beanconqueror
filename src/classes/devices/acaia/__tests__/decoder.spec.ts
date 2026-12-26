import { MessageType, ScaleMessageType } from '../common';
import { Decoder } from '../decoder';

// Notifications captured from a Pyxis (ST module) while water was poured.
// Each weight event (cmd 12 / msg 5) arrives right after a cmd 0x33 frame
// whose byte 3 is the weight's low byte, not a length.
const POUR_NOTIFICATIONS = [
  'ef dd 33 ef 03 00 00 02 0c 01 05 00 f2 14',
  'ef dd 0c 08 05 ef 03 00 00 02 0c f9 14',
  'ef dd 33 f4 03 00 00 02 0d 01 05 00 f7 15',
  'ef dd 0c 08 05 f4 03 00 00 02 0d fe 15',
  'ef dd 33 fa 03 00 00 02 0c 01 06 00 fd 15',
  'ef dd 0c 08 05 fa 03 00 00 02 0c 04 14',
  'ef dd 33 01 04 00 00 02 0c 01 06 00 04 16',
  'ef dd 0c 0c 05 01 04 00 00 02 0c 07 00 06 01 1c 16',
];

const IDLE_NOTIFICATIONS = [
  'ef dd 33 00 00 00 00 02 0d 00 00 00 02 0d',
  'ef dd 0c 08 05 00 00 00 00 02 0d 0a 12',
];

function toBuffer(hex: string): ArrayBuffer {
  return new Uint8Array(hex.split(' ').map((b) => parseInt(b, 16))).buffer;
}

function decodeWeights(notifications: string[]): number[] {
  const decoder = new Decoder();
  const weights: number[] = [];
  for (const notification of notifications) {
    const result = decoder.process(toBuffer(notification));
    for (const msg of result?.data ?? []) {
      if (
        msg.type === MessageType.MESSAGE &&
        msg.msgType === ScaleMessageType.WEIGHT
      ) {
        weights.push(msg.weight);
      }
    }
  }
  return weights;
}

describe('Acaia Decoder', () => {
  it('keeps every weight event that follows a cmd 0x33 frame while weight is on the scale', () => {
    // Arrange & Act
    const weights = decodeWeights(POUR_NOTIFICATIONS);

    // Assert
    expect(weights).toEqual([10.07, 10.12, 10.18, 10.25]);
  });

  it('decodes weight events next to cmd 0x33 frames at zero weight', () => {
    // Arrange & Act
    const weights = decodeWeights(IDLE_NOTIFICATIONS);

    // Assert
    expect(weights).toEqual([0]);
  });

  it('decodes a cmd 0x33 frame split across two notifications', () => {
    // Arrange
    const [first, second] = POUR_NOTIFICATIONS;
    const split = [first.slice(0, 17), first.slice(18), second];

    // Act
    const weights = decodeWeights(split);

    // Assert
    expect(weights).toEqual([10.07]);
  });
});
