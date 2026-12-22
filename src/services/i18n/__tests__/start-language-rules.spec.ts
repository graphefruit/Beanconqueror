import { appLanguageOfSystem } from '../start-language-rules';

describe('appLanguageOfSystem', () => {
  for (const [system, app] of [
    ['de-de', 'de'],
    ['de', 'de'],
    ['pt-br', 'pt'],
    ['ja-jp', 'ja'],
    ['fa-ir', 'fa'],
    ['zh-cn', 'zh'],
    ['zh-tw', 'zh_TW'],
    ['zh-hant-hk', 'zh_TW'],
    ['en-us', 'en'],
    ['it-it', 'en'],
    ['', 'en'],
  ]) {
    it(`chooses ${app} for ${system || 'no language'}`, () => {
      expect(appLanguageOfSystem(system)).toBe(app);
    });
  }
});
