import { sentenceText } from '../../../interfaces/i18n/sentence';
import { countsSentence } from '../counts-sentence';

describe('countsSentence', () => {
  const t = (_key: string, params?: Record<string, unknown>) =>
    `Export: ${params?.['done'] as string} of ${params?.['total'] as string} files`;

  it('puts the numbers of the language into the digits of values', () => {
    const counts = { done: 120, total: 2480 };

    expect(countsSentence(t, 'de', 'COUNT', counts)).toEqual([
      'Export: ',
      { number: '120', unit: '' },
      ' of ',
      { number: '2.480', unit: '' },
      ' files',
    ]);
    expect(sentenceText(countsSentence(t, 'en', 'COUNT', counts))).toBe(
      'Export: 120 of 2,480 files',
    );
  });
});
