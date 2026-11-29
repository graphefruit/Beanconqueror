import { IBeanParameter } from '../../interfaces/parameter/iBeanParameter';
import { SettingsPatch } from '../../stores/settings/settings-rules';

export type BeanParameterKey = keyof IBeanParameter;

/** The settings that choose the bean parameters: of the form, of the list. */
export type BeanParameterSetting =
  'bean_manage_parameters' | 'bean_visible_list_view_parameters';

export type BeanParameterSegment = 'general' | 'sortinformation';

export interface BeanParameterRow {
  readonly key: BeanParameterKey;
  readonly label: string;
  readonly tooltip: string;
  /** Always on: shown, but cannot be switched off. */
  readonly fixed: boolean;
  readonly lines: 'none' | undefined;
}

export interface BeanParameterCard {
  readonly title: string;
  readonly rows: readonly BeanParameterRow[];
}

/** Each parameter with its label; its tooltip is the label's key plus `_TOOLTIP`. */
const GENERAL: readonly (readonly [BeanParameterKey, string])[] = [
  ['name', 'BEAN_DATA_NAME'],
  ['roaster', 'BEAN_DATA_ROASTER'],
  ['buyDate', 'BEAN_DATA_BUY_DATE'],
  ['bestDate', 'BEAN_DATA_BEST_DATE'],
  ['openDate', 'BEAN_DATA_OPEN_DATE'],
  ['roastingDate', 'BEAN_DATA_ROASTING_DATE'],
  ['bean_roasting_type', 'BEAN_DATA_ROASTING_TYPE'],
  ['roast_range', 'BEAN_DATA_ROAST_NAME'],
  ['roast', 'BEAN_DATA_ROAST_NAME_TYPE'],
  ['rating', 'BREW_DATA_RATING'],
  ['beanMix', 'BEAN_SORT_MIX'],
];

const MORE: readonly (readonly [BeanParameterKey, string])[] = [
  ['weight', 'BEAN_DATA_WEIGHT'],
  ['cost', 'BEAN_DATA_COST'],
  ['aromatics', 'BEAN_DATA_AROMATICS'],
  ['cupping_points', 'BEAN_DATA_CUPPING_POINTS'],
  ['decaffeinated', 'BEAN_DATA_DECAFFEINATED'],
  ['url', 'BEAN_DATA_URL'],
  ['ean_article_number', 'BEAN_DATA_EAN'],
  ['co2e_kg', 'BEAN_DATA_CO2E_KG'],
  ['note', 'NOTES'],
  ['attachments', 'BREW_DATA_ATTACHMENTS'],
];

const SORT: readonly (readonly [BeanParameterKey, string])[] = [
  ['country', 'BEAN_DATA_COUNTRY'],
  ['region', 'BEAN_DATA_REGION'],
  ['farm', 'BEAN_DATA_FARM'],
  ['farmer', 'BEAN_DATA_FARMER'],
  ['elevation', 'BEAN_DATA_ELEVATION'],
  ['variety', 'BEAN_DATA_VARIETY'],
  ['processing', 'BEAN_DATA_PROCESSING'],
  ['harvest_time', 'BEAN_DATA_HARVEST_TIME'],
  ['percentage', 'BEAN_DATA_PERCENTAGE'],
  ['certification', 'BEAN_DATA_CERTIFICATION'],
  ['purchasing_price', 'BEAN_DATA_PURCHASING_PRICE'],
  ['fob_price', 'BEAN_DATA_FOB_PRICE'],
];

/**
 * Per setting, the parameters a bean always has in it and those it does not
 * offer: a bean needs its name, roaster, roast date and weight in the form,
 * and the list shows no emissions.
 */
const PAGES: Readonly<
  Record<
    BeanParameterSetting,
    {
      readonly fixed: readonly BeanParameterKey[];
      readonly left: readonly BeanParameterKey[];
    }
  >
> = {
  bean_manage_parameters: {
    fixed: ['name', 'roaster', 'roastingDate', 'weight'],
    left: [],
  },
  bean_visible_list_view_parameters: { fixed: ['name'], left: ['co2e_kg'] },
};

/** Every parameter a page switches. */
export const BEAN_PARAMETER_KEYS: readonly BeanParameterKey[] = [
  ...[...GENERAL, ...MORE, ...SORT].map(([key]) => key),
  'bean_information',
];

/** `lastWithoutLine` drops the line under the card's last row. */
function card(
  setting: BeanParameterSetting,
  title: string,
  fields: readonly (readonly [BeanParameterKey, string])[],
  lastWithoutLine: boolean,
): BeanParameterCard {
  const { fixed, left } = PAGES[setting];
  const shown = fields.filter(([key]) => !left.includes(key));
  return {
    title,
    rows: shown.map(([key, label], index) => ({
      key,
      label,
      tooltip: `${label}_TOOLTIP`,
      fixed: fixed.includes(key),
      lines: lastWithoutLine && index === shown.length - 1 ? 'none' : undefined,
    })),
  };
}

/** The cards of the parameters of `setting`, in the order of the bean form. */
export function beanParameterCards(setting: BeanParameterSetting): {
  general: readonly BeanParameterCard[];
  sort: BeanParameterCard;
} {
  return {
    general: [
      card(setting, 'BEAN_TAB_GENERAL_INFORMATION', GENERAL, false),
      card(setting, 'BEAN_SORT_MORE_INFORMATION', MORE, true),
    ],
    sort: card(setting, 'BEAN_SORT_INFORMATION', SORT, true),
  };
}

/** Switches the parameter `key` of `setting`. */
export function beanParameterPatch(
  setting: BeanParameterSetting,
  key: BeanParameterKey,
  value: boolean,
): SettingsPatch {
  return { [setting]: { [key]: value } };
}
