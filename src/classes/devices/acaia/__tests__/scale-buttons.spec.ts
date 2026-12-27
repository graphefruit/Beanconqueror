/**
 * Reading scale buttons from key items: the data byte and the id of the next item decide
 * the button, as in the old decoder; anything else is an "unknown" button.
 */
import { Frame, FrameReader, MessageType } from '../open-protocol';
import { buttonOf, readButtons, ScaleButton } from '../scale-buttons';
import {
  eventFrame,
  KEY,
  keyItem,
  timerItem,
  weightFrame,
  weightItem,
} from './acaia-test-kit';

/** An event message of these payload bytes after the length byte. */
function event(...body: number[]): Frame {
  return {
    type: MessageType.EVENT,
    payload: Uint8Array.from([body.length + 1, ...body]),
  };
}

const WEIGHT = weightItem(100, 1);

describe('scale buttons', () => {
  it('reads tare and start only when a weight item follows the key item', () => {
    expect(buttonOf(event(...keyItem(KEY.TARE), ...WEIGHT), 3)).toEqual({
      button: ScaleButton.TARE,
      timeMs: 0,
    });
    expect(buttonOf(event(...keyItem(KEY.START), ...WEIGHT), 3)?.button).toBe(
      ScaleButton.START,
    );
    expect(
      buttonOf(event(...keyItem(KEY.TARE), ...timerItem(0, 1, 2)), 3)?.button,
    ).toBe(ScaleButton.UNKNOWN);
  });

  it('reads stop and reset only when a timer item follows, with its time in ms', () => {
    expect(
      buttonOf(event(...keyItem(KEY.STOP), ...timerItem(1, 5, 3)), 3),
    ).toEqual({ button: ScaleButton.STOP, timeMs: 65_300 });
    expect(
      buttonOf(event(...keyItem(KEY.RESET), ...timerItem(0, 0, 0, 0)), 4),
    ).toEqual({ button: ScaleButton.RESET, timeMs: 0 });
    expect(buttonOf(event(...keyItem(KEY.STOP), ...WEIGHT), 3)?.button).toBe(
      ScaleButton.UNKNOWN,
    );
  });

  it('reads a key item with nothing after it as an unknown button', () => {
    expect(buttonOf(event(...keyItem(KEY.STOP)), 3)).toEqual({
      button: ScaleButton.UNKNOWN,
      timeMs: 0,
    });
  });

  it('reports no button for a message that does not begin with a key item', () => {
    expect(buttonOf(event(...WEIGHT, ...keyItem(KEY.TARE)), 3)).toBeNull();
    expect(buttonOf(event(0x08), 3)).toBeNull();
    expect(
      buttonOf(
        { type: MessageType.TIMER, payload: Uint8Array.of(0x08, 0x00) },
        3,
      ),
    ).toBeNull();
  });

  it('reads the buttons of every frame of a notification, keeping a partial frame', () => {
    // Arrange
    const tare = Array.from(eventFrame(keyItem(KEY.TARE), WEIGHT));
    const start = Array.from(eventFrame(keyItem(KEY.START), WEIGHT));

    // Act
    const first = readButtons(
      new FrameReader(),
      [...weightFrame(5), ...tare, ...start.slice(0, 4)],
      3,
    );
    const second = readButtons(first.reader, start.slice(4), 3);

    // Assert
    expect(first.presses.map((press) => press.button)).toEqual([
      ScaleButton.TARE,
    ]);
    expect(second.presses.map((press) => press.button)).toEqual([
      ScaleButton.START,
    ]);
  });
});
