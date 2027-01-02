import de from '../../../assets/i18n/de.json';
import { BeanManageParameter } from '../../../classes/parameter/beanManageParameter';
import { archiveAsks } from '../bean-archive-rules';
import { beanFieldEffects } from '../bean-field-effects';
import { BeanFieldKey } from '../bean-field-rows-rules';
import { extendedBeanSorts } from '../bean-sheet-rules';

const KEYS = Object.keys(new BeanManageParameter()) as BeanFieldKey[];
const withEffect = (effect: string) =>
  KEYS.filter((key) => beanFieldEffects(key).includes(effect));

describe('what the app does with a field of a bean in the form', () => {
  it('is the sorting of the list where that asks for the field', () => {
    const off = { buyDate: false, openDate: false, bestDate: false };
    const sorts = KEYS.filter(
      (key) =>
        extendedBeanSorts({ ...off, [key]: true }).length >
        extendedBeanSorts(off).length,
    );
    expect(withEffect('FIELDS_EFFECT_SORT')).toEqual(sorts);
  });

  it('is the question of the archive where that asks for the field', () => {
    const asks = KEYS.filter((key) => {
      const asked = archiveAsks({ rating: false, note: false, [key]: true });
      return asked.rating || asked.note;
    });
    expect(withEffect('FIELDS_EFFECT_ARCHIVE')).toEqual(asks);
  });

  it('is the import of the AI for what it reads only then', () => {
    const read: BeanFieldKey[] = [
      'aromatics',
      'bean_information',
      'bean_roasting_type',
      'cupping_points',
      'decaffeinated',
      'elevation',
      'farm',
      'farmer',
      'processing',
      'region',
      'variety',
    ];
    expect(withEffect('FIELDS_EFFECT_AI').sort()).toEqual(read);
  });

  it('names the opening by the first brew before the sorting, and nothing for the others', () => {
    expect(beanFieldEffects('openDate')).toEqual([
      'FIELDS_EFFECT_OPEN_DATE',
      'FIELDS_EFFECT_SORT',
    ]);
    expect(beanFieldEffects('cost')).toEqual([]);
    expect(beanFieldEffects('country')).toEqual([]);
  });

  it('is translated', () => {
    const german = de as unknown as Readonly<Record<string, string>>;
    for (const effect of KEYS.flatMap(beanFieldEffects)) {
      expect(german[effect]).withContext(effect).toBeTruthy();
    }
  });
});
