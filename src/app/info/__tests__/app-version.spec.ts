import { supportMailUrl } from '../app-version';

describe('supportMailUrl', () => {
  it('names version, build and system in the subject', () => {
    expect(
      supportMailUrl({ version: '8.8.0', build: '880', system: 'iOS' }),
    ).toBe(
      'mailto:info@beanconqueror.com?subject=BeanConqueror%208.8.0%20(880)%20%C2%B7%20iOS',
    );
  });

  it('names only the app where no version is known, e.g. in the browser', () => {
    expect(supportMailUrl(undefined)).toBe(
      'mailto:info@beanconqueror.com?subject=BeanConqueror',
    );
  });
});
