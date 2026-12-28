import { SayingScale } from '../../../brew-session/__tests__/linked-scale';
import { SessionByHand } from '../../../brew-session/__tests__/session-by-hand';
import { PREPARATION_STYLE_TYPE } from '../../../enums/preparations/preparationStyleTypes';
import type { ISettings } from '../../../interfaces/settings/iSettings';
import { TextToSpeechService } from '../../../services/textToSpeech/text-to-speech.service';
import { advance, useFakeClock } from '../../../test-utils/fake-clock';
import { BrewVoice } from '../brew-voice';

const STARTED = 'TEXT_TO_SPEECH.BREW_STARTED';
const ENDED = 'TEXT_TO_SPEECH.BREW_ENDED';
const time = (say: number) => `TEXT_TO_SPEECH.TIME ${say}`;

/** What is said while a brew goes on. With whole brews and the real voice it is in `brew-feedback*`. */
describe('BrewVoice', () => {
  let hand: SessionByHand;
  let speech: jasmine.SpyObj<TextToSpeechService>;
  let scale: SayingScale;

  useFakeClock();
  afterEach(() => hand.run.dispose());

  /** Opens a session whose settings say everything, but for what is different. */
  function follow(
    settings: Partial<ISettings> = {},
    {
      hasBluetooth = true,
      on,
    }: { hasBluetooth?: boolean; on?: SayingScale } = {},
  ) {
    hand?.run.dispose();
    speech = jasmine.createSpyObj<TextToSpeechService>('TextToSpeechService', [
      'end',
      'speak',
      'speakInFull',
      'speakTime',
    ]);
    hand = new SessionByHand({
      hasBluetooth,
      settings: {
        language: 'en',
        bluetooth_command_delay: 0,
        bluetooth_scale_tare_on_start_timer: false,
        brew_milliseconds: false,
        text_to_speech_active: true,
        text_to_speech_weight: true,
        text_to_speech_brew_time: true,
        text_to_speech_brew_time_interval: 5,
        text_to_speech_brew_start_end: true,
        text_to_speech_whole_grams: false,
        text_to_speech_interval_rate: 500,
        ...settings,
      },
    });
    hand.choose({ style: PREPARATION_STYLE_TYPE.POUR_OVER });
    if (on) {
      hand.connect(on);
    }
    new BrewVoice(hand.run, {
      speech,
      settings: hand.settings,
      text: (key) => key,
    });
  }

  /** The same with a scale that is read, as after the opening of a form. */
  function weigh(grams: number, settings: Partial<ISettings> = {}) {
    scale = new SayingScale();
    follow(settings, { on: scale });
    hand.run.parts.readingPath.showScale();
    scale.weigh(grams);
  }

  const weights = () => speech.speak.calls.allArgs().map(([text]) => text);
  const times = () => speech.speakTime.calls.allArgs().map(([text]) => text);
  const texts = () => speech.speakInFull.calls.allArgs().flat();

  describe('says the weight', () => {
    it('on the scale before the brew, with tenths in the language of the app', async () => {
      weigh(18.26, { language: 'de' });
      await advance(500);
      scale.weigh(18.04);
      await advance(500);

      expect(weights()).toEqual(['18,3', '18']);
    });

    for (const style of [
      PREPARATION_STYLE_TYPE.POUR_OVER,
      PREPARATION_STYLE_TYPE.ESPRESSO,
    ]) {
      it(`for ${style} as it is shown, in whole grams when they are chosen`, async () => {
        weigh(18.46);
        hand.choose({ style });
        await advance(1000);
        expect(weights()).toEqual(['18.5', '18.5']);

        weigh(18.46, { text_to_speech_whole_grams: true });
        hand.choose({ style });
        await advance(500);
        expect(weights()).toEqual(['19']);
      });
    }

    it('not while the devices still get ready, as the scale is tared by then', async () => {
      scale = new SayingScale();
      scale.weigh(150);
      follow({}, { on: scale });
      await advance(1000);
      expect(weights()).toEqual([]);

      hand.run.parts.readingPath.showScale();
      scale.weigh(0);
      await advance(500);
      expect(weights()).toEqual(['0']);
    });

    it('that counts for the brew while it runs, not another one the scale shows', async () => {
      weigh(18.26, { text_to_speech_brew_start_end: false });
      await hand.run.start('button');
      speech.speak.calls.reset();
      scale.weigh(31.46);
      await advance(500);
      hand.run.press('ignoreWeight');
      scale.weigh(60.24);
      await advance(500);

      expect(weights()).toEqual(['31.5', '31.5']);
    });

    it('of a scale that connects only later after one interval', async () => {
      follow();
      scale = new SayingScale();
      scale.weigh(18.26);
      hand.connect(scale);
      hand.run.parts.readingPath.showScale();
      await advance(500);

      expect(weights()).toEqual(['18.3']);
    });

    it('that is made up in a browser as often as any other', async () => {
      follow({ text_to_speech_brew_start_end: false }, { hasBluetooth: false });
      await hand.run.start('button');
      await advance(1000);

      // The voice is due just before the fifth and the tenth one.
      const { weight } = hand.run.parts.recorder.flow;
      expect(weights()).toEqual([
        weight[3].actual_weight.toString(),
        weight[8].actual_weight.toString(),
      ]);
    });

    for (const settings of [
      { text_to_speech_active: false },
      { text_to_speech_weight: false },
    ]) {
      it(`not with ${JSON.stringify(settings)}`, async () => {
        weigh(18.26, settings);
        await advance(5000);

        expect(speech.speak.calls.count()).toBe(0);
      });
    }

    it('not without a scale', async () => {
      follow({ text_to_speech_brew_start_end: false });
      await hand.run.start('button');
      await advance(5000);

      expect(speech.speak.calls.count()).toBe(0);
    });

    for (const by of ['button', 'scaleButton'] as const) {
      it(`no more while the brew stands, and again once ${by} lets it go on`, async () => {
        weigh(18.26, { text_to_speech_brew_start_end: false });
        await hand.run.start('button');
        scale.weigh(31.46);
        await advance(500);
        expect(weights()).toEqual(['31.5']);

        hand.run.stop('button');
        await advance(1000);
        expect(weights()).toEqual(['31.5']);

        hand.run.resume(by);
        scale.weigh(40.02);
        await advance(500);
        expect(weights()).toEqual(['31.5', '40']);
      });
    }

    it('on the scale again after a reset', async () => {
      weigh(18.26, { text_to_speech_brew_start_end: false });
      await hand.run.start('button');
      hand.run.stop('button');
      await advance(500);
      speech.speak.calls.reset();

      void hand.run.reset();
      scale.weigh(18.26);
      await advance(500);

      expect(weights()).toEqual(['18.3']);
    });

    const begins: Record<string, () => void> = {
      'its start': () => hand.run.progress.begins('button'),
      'the wait for its machine': () => hand.run.progress.waits('machine'),
      '"Resume"': () => hand.run.progress.goesOn(),
      'a reset': () => hand.run.progress.resets(),
    };
    for (const [what, begin] of Object.entries(begins)) {
      it(`only a whole interval after ${what}`, async () => {
        weigh(18.26);
        await advance(400);
        begin();
        await advance(400);
        expect(weights()).toEqual([]);

        await advance(100);
        expect(weights()).toEqual(['18.3']);
      });
    }

    it('no more once the session is over', async () => {
      weigh(18.26);
      await hand.run.start('button');
      hand.run.dispose();
      speech.speak.calls.reset();
      await advance(5000);

      expect(speech.speak.calls.count()).toBe(0);
      expect(speech.end.calls.count()).toBe(1);
    });
  });

  describe('says start and end of the brew', () => {
    it('also without a scale', async () => {
      follow();
      await hand.run.start('button');
      hand.run.stop('button');

      expect(texts()).toEqual([STARTED]);
      expect(speech.speak.calls.allArgs()).toEqual([[ENDED, true]]);
    });

    it('but not without its switch, and then only ends what is still said', async () => {
      follow({ text_to_speech_brew_start_end: false });
      await hand.run.start('button');
      hand.run.stop('button');

      expect(texts()).toEqual([]);
      expect(speech.speak.calls.count()).toBe(0);
      expect(speech.end.calls.count()).toBe(1);
    });

    it('but nothing at all while the voice is off', async () => {
      follow({ text_to_speech_active: false });
      await hand.run.start('button');
      await advance(6000);
      hand.run.stop('button');
      hand.run.dispose();

      for (const said of Object.values(speech)) {
        expect(said).not.toHaveBeenCalled();
      }
    });
  });

  describe('says the time', () => {
    it('that the clock shows as it reaches a multiple of the interval', async () => {
      follow();
      await hand.run.start('button');
      await advance(11_000);

      expect(times()).toEqual([time(5), time(10)]);
    });

    it('in quarter seconds where the clock shows milliseconds', async () => {
      follow({
        brew_milliseconds: true,
        text_to_speech_brew_time_interval: 0.25,
      });
      await hand.run.start('button');
      await advance(1010);

      expect(times()).toEqual([time(0.25), time(0.5), time(0.75), time(1)]);
    });

    it('also the first second after a start', async () => {
      follow({ text_to_speech_brew_time_interval: 1 });
      await hand.run.start('button');
      await advance(2100);

      expect(times()).toEqual([time(1), time(2)]);
    });

    it('from 0 again once the shot of a brew that runs begins only then', async () => {
      follow({ text_to_speech_brew_time_interval: 1 });
      await hand.run.start('button');
      await advance(3100);
      hand.run.clock.reset();
      hand.run.clock.start();
      hand.run.progress.tell({ kind: 'countsAnew' });
      await advance(1100);

      expect(times()).toEqual([time(1), time(2), time(3), time(1)]);
    });

    it('not at once after "Resume" where somebody has entered another one in the pause', async () => {
      follow();
      await hand.run.start('button');
      await advance(4100);
      hand.run.stop('button');
      hand.run.enterTime({ seconds: 12, milliseconds: 0 });
      hand.run.resume('button');
      await advance(3500);

      expect(times()).toEqual([time(15)]);
    });

    it('from where the clock stands after "Resume"', async () => {
      follow();
      await hand.run.start('button');
      await advance(4100);
      hand.run.stop('button');
      await advance(3000);
      hand.run.resume('button');
      await advance(6500);

      expect(times()).toEqual([time(5), time(10)]);
    });

    it('not without its switch', async () => {
      follow({ text_to_speech_brew_time: false });
      await hand.run.start('button');
      await advance(6000);

      expect(times()).toEqual([]);
    });
  });
});
