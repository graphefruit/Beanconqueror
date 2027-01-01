import type { SheetKey } from '../../../components/ui/sheet-keys/sheet-keys.component';
import type { AppText } from '../../../interfaces/i18n/appText';

/** What a sheet that works something out closes with once that is taken over. */
export const TAKEN_OVER = 'taken';

/** The keys at the foot of such a sheet; `said` is the key of what is taken over, in words. */
export function calculatorKeys(
  t: AppText,
  said: string,
  hasResult: boolean,
): readonly SheetKey<'close' | 'take'>[] {
  return [
    { press: 'close', text: t('CLOSE') },
    {
      press: 'take',
      text: t('SHOT_IMPORT.TAKE_OVER'),
      said: t(said),
      isMain: true,
      isWaiting: !hasResult,
    },
  ];
}
