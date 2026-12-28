import { SayingScale } from '../../../../brew-session/__tests__/linked-scale';
import { SessionByHand } from '../../../../brew-session/__tests__/session-by-hand';
import {
  BARISTA_SERIES,
  BREW_FORM,
  STORED_BREW,
  type BrewMode,
} from '../../../../brew-session/brew-modes';
import type { BrewMachine } from '../../../../brew-session/machines/brew-machine';
import { PreparationDeviceType } from '../../../../classes/preparationDevice';
import type { ISettings } from '../../../../interfaces/settings/iSettings';
import { brewTargetWeight } from '../../graph/brew-marks';
import { markedStop } from '../marked-stop';

const { MOVE2, SANREMO_YOU, XENIA } = PreparationDeviceType;

/** The weight that the graph of the old form marks, which is where the brew stops. */
describe('markedStop', () => {
  let hand: SessionByHand;
  /** What is stored with the brew of its machine. */
  let chosen: { type: PreparationDeviceType; params: object } | undefined;

  beforeEach(() => open());

  afterEach(() => hand.run.dispose());

  /** On a scale and with a webhook, so that every case shows where that does not count. */
  function open(
    mode: BrewMode = BREW_FORM,
    webhook: object = { active: true, url: 'https://example.org' },
  ): void {
    hand?.run.dispose();
    chosen = undefined;
    hand = new SessionByHand({
      mode,
      settings: {
        bluetooth_command_delay: 0,
        brew_by_weight_webhook: webhook,
      } as Partial<ISettings>,
    });
    hand.connect(new SayingScale());
    hand.run.parts.scaleLink.holdForRecording();
  }

  const marked = () =>
    brewTargetWeight(
      chosen ?? { type: PreparationDeviceType.NONE, params: {} },
      markedStop(hand.run),
    );

  /** The brew has begun without a machine to end it, so the webhook does at so many grams. */
  function holdWebhook(grams: number): void {
    hand.choose({ beverage: grams });
    hand.run.parts.weightStops.start();
  }

  /** The machine names the program of a barista shot, which is stopped at so many grams; null for none. */
  function nameShot(grams: number | null): void {
    const { weightStops } = hand.run.parts;
    weightStops.forget();
    weightStops.nameShot({
      runningShot: () => ({ program: 'P1' }),
      weightStop: () => grams && { grams, lag: 1, ahead: true },
    } as unknown as BrewMachine);
  }

  function choose(type: PreparationDeviceType, params: object = {}): void {
    chosen = { type, params };
    connect();
  }

  function connect(connected = true): void {
    hand.connectMachine({
      ...chosen,
      connected,
      driver: connected ? {} : undefined,
    });
  }

  it('is the weight of the webhook that the brew has started with, without a machine', () => {
    holdWebhook(40);
    expect(marked()).toBe(40);
  });

  it('is that also of a brew that a tap has started, but none where the webhook takes no part', async () => {
    const url = 'https://example.org/stop';
    const startedAt40 = async (webhook: object, mode?: BrewMode) => {
      open(mode, webhook);
      hand.choose({ beverage: 40 });
      await hand.run.start('button');
      return marked();
    };
    expect(await startedAt40({ active: true, url })).toBe(40);
    expect(await startedAt40({ active: false, url }))
      .withContext('switched off')
      .toBeUndefined();
    expect(await startedAt40({ active: true, url: ' ' }))
      .withContext('without address')
      .toBeUndefined();
    expect(await startedAt40({ active: true, url }, BARISTA_SERIES))
      .withContext('barista mode')
      .toBeUndefined();
  });

  describe('of the program of a barista shot', () => {
    beforeEach(() => open(BARISTA_SERIES));

    it('is its weight while the machine is connected', () => {
      holdWebhook(30);
      choose(SANREMO_YOU);
      nameShot(38);
      expect(marked()).toBe(38);

      nameShot(null);
      expect(marked()).toBeUndefined();
    });

    it('is none without a scale, as nothing stops', () => {
      choose(SANREMO_YOU);
      hand.connect(null);
      hand.run.parts.scaleLink.releaseRecording();
      nameShot(38);
      expect(marked()).toBeUndefined();
    });

    it('is none while the machine is not connected, as nothing stops', () => {
      nameShot(38);
      expect(marked()).toBeUndefined();
    });
  });

  describe('of the machine', () => {
    beforeEach(() => choose(MOVE2, { stopAtWeight: 36 }));

    it('is its weight while it is connected and can stop the brew', () => {
      expect(marked()).toBe(36);
    });

    it('is none while it is not connected, as nothing stops', () => {
      connect(false);
      expect(marked()).toBeUndefined();
    });

    it('is that of a stored brew, connected or not, like in its details, until it is recorded anew', () => {
      open(STORED_BREW);
      choose(MOVE2, { stopAtWeight: 36 });
      connect(false);
      expect(marked()).toBe(36);

      void hand.run.reset();
      expect(marked()).toBeUndefined();
    });

    it('is its weight also beside a webhook that would fire earlier', () => {
      connect(false);
      holdWebhook(30);
      connect();
      expect(marked()).toBe(36);
    });

    it('is the one that is chosen for a new brew, not that of a barista program', () => {
      nameShot(38);
      expect(marked()).toBe(36);
    });

    it('is none for a Xenia that runs a script of its own at weight, beside which the webhook stops the brew', () => {
      const params = {
        scriptStartId: 2,
        scriptAtWeightReachedId: 5,
        scriptAtWeightReachedNumber: 40,
      };
      choose(XENIA, params);
      expect(marked()).toBeUndefined();

      connect(false);
      holdWebhook(30);
      choose(XENIA, params);
      expect(marked()).toBe(30);
    });
  });
});
