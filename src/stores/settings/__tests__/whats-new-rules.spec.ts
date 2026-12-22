import {
  compareVersions,
  newsTopics,
  releasedVersions,
  shortVersion,
  updateLines,
  whatsNewAtStart,
} from '../whats-new-rules';

describe('updateLines', () => {
  const news = [
    'For all',
    '[ANDROID]Only Android',
    '[IOS]Only iOS',
    '',
    '<b>Heading</b>',
    '[ANDROID]<b>Android heading</b>',
  ];

  it('shows the lines for Android without their mark', () => {
    expect(updateLines(news, 'android')).toEqual([
      { html: 'For all', kind: 'point' },
      { html: 'Only Android', kind: 'point' },
      { html: '', kind: 'blank' },
      { html: '<b>Heading</b>', kind: 'heading' },
      // A mark in front of the bold text keeps it a point, as before.
      { html: '<b>Android heading</b>', kind: 'point' },
    ]);
  });

  it('shows the lines for iOS without their mark', () => {
    expect(updateLines(news, 'ios')).toEqual([
      { html: 'For all', kind: 'point' },
      { html: 'Only iOS', kind: 'point' },
      { html: '', kind: 'blank' },
      { html: '<b>Heading</b>', kind: 'heading' },
    ]);
  });

  it('leaves out lines for a platform in the browser', () => {
    expect(updateLines(news, 'other')).toEqual([
      { html: 'For all', kind: 'point' },
      { html: '', kind: 'blank' },
      { html: '<b>Heading</b>', kind: 'heading' },
    ]);
  });

  it('shows nothing for a version without news', () => {
    // A missing translation comes back as its key.
    expect(
      updateLines('UPDATE_TEXT_TITLE_TITLE.1.0.0.DESCRIPTION', 'ios'),
    ).toEqual([]);
    expect(updateLines(undefined, 'ios')).toEqual([]);
    expect(updateLines(['ok', 3], 'ios')).toEqual([
      { html: 'ok', kind: 'point' },
    ]);
  });
});

describe('newsTopics', () => {
  it('makes each bold line a topic with the points below it', () => {
    const lines = updateLines(
      ['Before', '', '<b>One</b>', 'a', 'b', '', '<b>Two &amp; more</b>', 'c'],
      'other',
    );
    expect(newsTopics(lines)).toEqual([
      { heading: undefined, points: ['Before'] },
      { heading: 'One', points: ['a', 'b'] },
      { heading: 'Two &amp; more', points: ['c'] },
    ]);
  });

  it('has no topic without news', () => {
    expect(newsTopics(updateLines(['', ''], 'ios'))).toEqual([]);
  });
});

describe('compareVersions', () => {
  it('compares each part as a number', () => {
    expect(compareVersions('8.10.0', '8.9.0')).toBeGreaterThan(0);
    expect(compareVersions('8.8.2', '8.8.0')).toBeGreaterThan(0);
    expect(compareVersions('8.8', '8.8.0')).toBe(0);
    expect(compareVersions('6.4.1', '6.42.0')).toBeLessThan(0);
  });
});

describe('releasedVersions', () => {
  it('lists the versions with news, the newest first', () => {
    expect(
      releasedVersions(['8.7.0', '8.10.0', 'TITLE', '8.8.0', '8.8.0', '9']),
    ).toEqual(['9', '8.10.0', '8.8.0', '8.7.0']);
  });
});

describe('shortVersion', () => {
  it('leaves out a patch of zero', () => {
    expect(shortVersion('8.8.0')).toBe('8.8');
    expect(shortVersion('8.10.1')).toBe('8.10.1');
    expect(shortVersion('9')).toBe('9');
  });
});

describe('whatsNewAtStart', () => {
  const released = ['9.0.0', '8.8.0', '8.7.0'];

  it('shows every version since the one last seen, up to the app', () => {
    expect(
      whatsNewAtStart({
        released,
        app: '9.0.1',
        stored: '8.7.0',
        displayed: [],
        newInstall: false,
      }),
    ).toEqual({ show: ['9.0.0', '8.8.0'], after: '8.7.0', store: '9.0.1' });
  });

  it('shows the news of a version once a hotfix of it is installed', () => {
    expect(
      whatsNewAtStart({
        released,
        app: '8.8.2',
        stored: '8.7.0',
        displayed: [],
        newInstall: false,
      }),
    ).toEqual({ show: ['8.8.0'], after: '8.7.0', store: '8.8.2' });
  });

  it('shows nothing again and writes nothing once seen', () => {
    expect(
      whatsNewAtStart({
        released,
        app: '8.8.2',
        stored: '8.8.2',
        displayed: [],
        newInstall: false,
      }),
    ).toEqual({ show: [], after: '8.8.2', store: undefined });
  });

  it('takes the highest screen seen before when none is stored', () => {
    expect(
      whatsNewAtStart({
        released,
        app: '9.0.0',
        stored: '',
        displayed: ['6.4.1', '8.8.0', 'x', 7],
        newInstall: false,
      }),
    ).toEqual({ show: ['9.0.0'], after: '8.8.0', store: '9.0.0' });
    // Nothing new: the screens seen before keep standing for it.
    expect(
      whatsNewAtStart({
        released,
        app: '8.8.0',
        stored: '',
        displayed: ['8.8.0'],
        newInstall: false,
      }),
    ).toEqual({ show: [], after: '8.8.0', store: undefined });
  });

  it('shows every version up to the app when nothing was ever seen', () => {
    expect(
      whatsNewAtStart({
        released,
        app: '8.8.0',
        stored: '',
        displayed: undefined,
        newInstall: false,
      }),
    ).toEqual({ show: ['8.8.0', '8.7.0'], after: undefined, store: '8.8.0' });
  });

  it('shows a new installation nothing and counts its version as seen', () => {
    expect(
      whatsNewAtStart({
        released,
        app: '9.0.0',
        stored: '',
        displayed: [],
        newInstall: true,
      }),
    ).toEqual({ show: [], after: '9.0.0', store: '9.0.0' });
  });

  it('keeps a later version seen when an older app starts', () => {
    expect(
      whatsNewAtStart({
        released,
        app: '8.8.0',
        stored: '9.0.0',
        displayed: [],
        newInstall: false,
      }),
    ).toEqual({ show: [], after: '9.0.0', store: undefined });
  });

  it('shows nothing for an app version it cannot read', () => {
    expect(
      whatsNewAtStart({
        released,
        app: 'web',
        stored: '8.7.0',
        displayed: [],
        newInstall: false,
      }),
    ).toEqual({ show: [], after: '8.7.0', store: undefined });
  });
});
