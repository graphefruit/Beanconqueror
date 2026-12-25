import en from '../../../../assets/i18n/en.json';
import { sourcesWith } from '../../../../test-utils/sources-with';
import { fileTranslator } from '../../../../test-utils/translator';
import { moreValues } from '../more-values';

describe('the values that a live plate leaves out', () => {
  const facts = {
    sources: sourcesWith({ scale: true }),
    text: fileTranslator(en),
    language: 'en',
    dose: 18,
    firstDrip: 6,
  };

  it('have their name, their number and its unit', () => {
    const reading = { seconds: 24, averageFlow: 1.318 };
    expect(moreValues(['averageFlow', 'dripTime'], reading, facts)).toEqual([
      { name: 'Average flow', text: '1.32', unit: 'g/s' },
      { name: 'Coffee Brew Time', text: '0:18', unit: '' },
    ]);
  });

  it('are a dash without a unit where nobody sends them', () => {
    const [flow] = moreValues(['averageFlow'], { seconds: 0 }, facts);
    expect(flow).toEqual({ name: 'Average flow', text: '–', unit: '' });
  });
});
