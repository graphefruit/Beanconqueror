import { updateLines } from '../update-description';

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
