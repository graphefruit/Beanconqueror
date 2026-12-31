import { MessageType, ScaleMessageType } from '../common';
import { Decoder } from '../decoder';

// Captured from a scale that sends a message of the undocumented type 0x33 before every weight.
// Its byte 3 is part of the weight, not a length.
const UNKNOWN = 'ef dd 33 ef 03 00 00 02 0c 01 05 00 f2 14';
const WEIGHT = 'ef dd 0c 08 05 ef 03 00 00 02 0c f9 14';
const NEXT_UNKNOWN = 'ef dd 33 f4 03 00 00 02 0d 01 05 00 f7 15';
const NEXT_WEIGHT = 'ef dd 0c 08 05 f4 03 00 00 02 0d fe 15';

const bytesOf = (hex: string) => hex.split(' ').map((b) => parseInt(b, 16));

function weightsOf(notifications: number[][]): (number | null)[] {
  const decoder = new Decoder();
  return notifications.flatMap((bytes) =>
    (decoder.process(new Uint8Array(bytes).buffer)?.data ?? []).flatMap(
      (message) =>
        message.type === MessageType.MESSAGE &&
        message.msgType === ScaleMessageType.WEIGHT
          ? [message.weight]
          : [],
    ),
  );
}

describe('Acaia decoder of the former routine', () => {
  const messages = [UNKNOWN, WEIGHT, NEXT_UNKNOWN, NEXT_WEIGHT].map(bytesOf);

  it('reads the weight behind a message of an unknown type', () => {
    expect(weightsOf(messages)).toEqual([10.07, 10.12]);
  });

  it('reads it when all arrive in one notification', () => {
    expect(weightsOf([messages.flat()])).toEqual([10.07, 10.12]);
  });

  it('reads it when the notifications cut the messages', () => {
    const bytes = messages.flat();

    expect(
      weightsOf([bytes.slice(0, 5), bytes.slice(5, 20), bytes.slice(20)]),
    ).toEqual([10.07, 10.12]);
  });
});
