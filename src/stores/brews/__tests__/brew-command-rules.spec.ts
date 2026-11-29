import { formerBestBrews } from '../brew-command-rules';

describe('brew command rules', () => {
  const brew = (uuid: string, bean: string, best_brew: unknown) => ({
    bean,
    best_brew,
    config: { uuid },
  });

  it('names the other best brews of the bean only', () => {
    expect(
      formerBestBrews(
        [
          brew('a', 'bean', true),
          brew('b', 'bean', false),
          brew('self', 'bean', true),
          brew('c', 'other', true),
          brew('d', 'bean', 'true'),
          brew('e', 'bean', true),
        ],
        'bean',
        'self',
      ),
    ).toEqual(['a', 'e']);
  });

  it('skips stored entries that are no objects or have no uuid', () => {
    expect(
      formerBestBrews(
        [
          null,
          7,
          'x',
          { bean: 'bean', best_brew: true },
          brew('a', 'bean', true),
        ],
        'bean',
        'self',
      ),
    ).toEqual(['a']);
  });
});
