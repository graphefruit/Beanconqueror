import { ISettings } from '../../interfaces/settings/iSettings';
import { itKnownWrong } from '../../test-utils/known-wrong';
import { useBaristaMode } from './barista-mode';
import { ENDS_WHEN_DRY } from './brew-session-driver';
import fastShot from './recordings/fast-shot.json';

const STARTED = 'TEXT_TO_SPEECH.BREW_STARTED';
const ENDED = 'TEXT_TO_SPEECH.BREW_ENDED';

/** What the phone tells of a barista shot to someone who looks at the machine, and where it sends it. */
describe('With a barista shot the phone', () => {
  const open = useBaristaMode();

  /** Two shots in a row with these settings. */
  const pullTwo = async (settings: Partial<ISettings>) => {
    const { driver, pull, scale } = await open({
      settings: { ...ENDS_WHEN_DRY, ...settings },
    });
    await pull(1, fastShot);
    scale.put({ brew: 0 });
    await pull(1, fastShot);
    return driver.result();
  };

  it('says once that it started and once that it ended', async () => {
    const { spoken } = await pullTwo({
      text_to_speech_active: true,
      text_to_speech_weight: false,
      text_to_speech_brew_time: false,
    });
    expect(spoken).toEqual([STARTED, ENDED, STARTED, ENDED]);
  });

  it('says the time every five seconds and the weight as it rises', async () => {
    const { driver, machine } = await open({
      settings: { ...ENDS_WHEN_DRY, text_to_speech_active: true },
    });
    machine.pressProgram(1);
    await driver.play(fastShot);

    const { spoken } = driver.result();
    const during = spoken.slice(
      spoken.indexOf(STARTED) + 1,
      spoken.indexOf(ENDED),
    );
    const isTime = (text: string) => text.startsWith('TEXT_TO_SPEECH.TIME');
    expect(during.filter(isTime)).toEqual([
      'TEXT_TO_SPEECH.TIME 5',
      'TEXT_TO_SPEECH.TIME 10',
    ]);
    const weights = during.filter((text) => !isTime(text)).map(Number);
    expect(weights.length).toBeGreaterThan(15);
    expect(weights).toEqual([...weights].sort((a, b) => a - b));
    expect(weights.at(-1)).toBe(35.7);
  });

  it('is silent and still with the settings of a new installation', async () => {
    const { spoken, vibrations } = await pullTwo({});
    expect([spoken, vibrations]).toEqual([[], 0]);
  });

  it('vibrates once when it ends', async () => {
    const { vibrations } = await pullTwo({
      haptic_feedback_active: true,
      haptic_feedback_brew_stopped: true,
    });
    expect(vibrations).toBe(2);
  });

  itKnownWrong(
    'vibrates once when it starts',
    'only a brew that is started in the form is felt',
    async () => {
      const { vibrations } = await pullTwo({
        haptic_feedback_active: true,
        haptic_feedback_brew_started: true,
      });
      expect(vibrations).toBe(2);
    },
  );

  it('sends it to Visualizer once it is stored, when uploads are automatic', async () => {
    const { shots, uploads } = await pullTwo({
      visualizer_active: true,
      visualizer_upload_automatic: true,
    });
    expect(uploads.length).toBe(2);
    expect(uploads).toEqual(shots.map(({ brew }) => brew.config.uuid));
  });

  it('sends it nowhere while uploads are not automatic', async () => {
    const { uploads } = await pullTwo({ visualizer_active: true });
    expect(uploads).toEqual([]);
  });

  it('sends it nowhere while Visualizer is switched off', async () => {
    const { uploads } = await pullTwo({ visualizer_upload_automatic: true });
    expect(uploads).toEqual([]);
  });
});
