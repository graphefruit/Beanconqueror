import { BrewRecordings } from '../brew-recordings';

describe('BrewRecordings', () => {
  const newBrew = {};
  const baristaMode = {};
  let recordings: BrewRecordings;

  beforeEach(() => (recordings = new BrewRecordings()));

  it('holds none before a brew runs', () => {
    expect(recordings.any()).toBeFalse();
  });

  it('holds a brew from its first tick until it ends', () => {
    recordings.note(newBrew, true);
    recordings.note(newBrew, true);
    expect(recordings.any()).toBeTrue();

    recordings.note(newBrew, false);
    expect(recordings.any()).toBeFalse();
  });

  it('keeps the recording of one form when another form ends or only is open', () => {
    recordings.note(newBrew, true);
    recordings.note(baristaMode, true);

    recordings.note(baristaMode, false);
    recordings.note({}, false);

    expect(recordings.any()).toBeTrue();
  });
});
