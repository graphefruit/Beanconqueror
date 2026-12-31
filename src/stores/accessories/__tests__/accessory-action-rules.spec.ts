import de from '../../../assets/i18n/de.json';
import en from '../../../assets/i18n/en.json';
import { takenDeleteText } from '../accessory-action-rules';

describe('takenDeleteText', () => {
  it('leaves it to the text with the one count without brews of a tool', () => {
    expect(takenDeleteText({ named: 3, taken: 0 })).toBeUndefined();
  });

  it('names both counts the card adds up', () => {
    expect(takenDeleteText({ named: 3, taken: 12 })).toEqual({
      key: 'ACCESSORY.DELETE_SHEET_TEXT_TAKEN',
      params: { count: 3, taken: 12 },
    });
  });

  it('says that no brew changes when all were made with a tool', () => {
    expect(takenDeleteText({ named: 0, taken: 12 })).toEqual({
      key: 'ACCESSORY.DELETE_SHEET_TEXT_ONLY_TAKEN',
      params: { count: 0, taken: 12 },
    });
  });

  it('has its texts with their counts', () => {
    for (const texts of [de.ACCESSORY, en.ACCESSORY]) {
      expect(texts.DELETE_SHEET_TEXT_TAKEN).toContain('{{count}}');
      expect(texts.DELETE_SHEET_TEXT_TAKEN).toContain('{{taken}}');
      expect(texts.DELETE_SHEET_TEXT_ONLY_TAKEN).toContain('{{taken}}');
    }
  });
});
