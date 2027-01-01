import type { AppText } from '../../../../interfaces/i18n/appText';
import type { BeanLine } from '../../../../stores/brews/bean-line-rules';
import { titleText } from '../../../../stores/brews/brew-bean-names';
import type { ChoiceSources } from '../../../../stores/brews/brew-choice-rules';
import type { ChosenView } from '../plate/chosen-view';
import type { ChoiceKind, ChoiceNote, ChoiceView } from './choice-view';

/** How the machine of a method stands, for a brew that is still to come. */
export interface MachineStanding {
  readonly state: string;
  readonly isBusy: boolean;
  readonly isThere: boolean;
}

/** The ends of the keys that name each of them. */
const NAMES: Readonly<Record<ChoiceKind, string>> = {
  bean: 'BEAN',
  method: 'METHOD',
  mill: 'MILL',
};

const PICTURES: Readonly<Record<ChoiceKind, string>> = {
  bean: 'beanconqueror-nodo-coffee-bean',
  method: 'beanconqueror-nodo-coffee-maker',
  mill: 'beanconqueror-nodo-coffee-grinder',
};

/** Of which there is one to choose; the archive does not count. */
export function offeredKinds({
  beans,
  methods,
  mills,
}: Pick<ChoiceSources, 'beans' | 'methods' | 'mills'>): Readonly<
  Record<ChoiceKind, boolean>
> {
  const isOpen = ({ finished }: { readonly finished: boolean }) => !finished;
  return {
    bean: beans.some(isOpen),
    method: methods.some(isOpen),
    mill: mills.some(isOpen),
  };
}

/** The key of what to do first where one is missing, "Choose a grinder first". */
export function missingText(kind: ChoiceKind, isAnyThere: boolean): string {
  return `BREW_HEAD.${isAnyThere ? 'CHOOSE' : 'ADD'}_${NAMES[kind]}_FIRST`;
}

function missingView(
  kind: ChoiceKind,
  sort: string,
  isAnyThere: boolean,
  t: AppText,
): ChoiceView {
  return {
    kind,
    sort,
    name: t(`BREW_HEAD.${isAnyThere ? 'CHOOSE' : 'ADD'}_${NAMES[kind]}`),
    notes: [{ text: t(`BREW_HEAD.${isAnyThere ? 'NOT_CHOSEN' : 'NONE_YET'}`) }],
    picture: { icon: PICTURES[kind] },
    state: isAnyThere ? 'missing' : 'noneYet',
  };
}

/** The bean `at` of a brew with `count` beans; `isAnyThere`: there is one to choose. */
export function beanRow(
  line: BeanLine,
  {
    at,
    count,
    isAnyThere,
  }: {
    readonly at: number;
    readonly count: number;
    readonly isAnyThere: boolean;
  },
  t: AppText,
): ChoiceView {
  const sort =
    count > 1
      ? t('BREW_HEAD.BEAN_OF', { index: at + 1, count })
      : t('BEAN_DETAIL_TITLE');
  return line.bean
    ? {
        kind: 'bean',
        sort,
        name: titleText(line),
        notes: stockNotes(line, t),
        picture: {
          icon: PICTURES.bean,
          ...(line.photo && { photo: line.photo }),
        },
        roast: line.photo ? 0 : line.roast,
        state: 'chosen',
      }
    : missingView('bean', sort, isAnyThere, t);
}

/** What is not enough says it all; the age goes with what is there. */
function stockNotes(
  { rest, tooMuch, isLow, age, ageShort }: BeanLine,
  t: AppText,
): ChoiceNote[] {
  if (tooMuch) {
    return [{ text: tooMuch, tone: 'warn' }];
  }
  if (!rest) {
    return age ? [{ text: age }] : [];
  }
  const isEmpty = rest.text === rest.short;
  const low = isEmpty
    ? rest.text
    : `${rest.short}, ${t('BREW_BEAN_LINE.ALMOST_EMPTY')}`;
  return [
    isLow ? { text: low, tone: 'low' } : { text: rest.short },
    ...(ageShort ? [{ text: ageShort }] : []),
  ];
}

export interface MethodFacts {
  readonly isAnyThere: boolean;
  /** The key of its style; '' for none. */
  readonly style: string;
  /** Left out for no machine, and once the shot is over. */
  readonly machine?: MachineStanding;
}

/** `chosen` as the sheets name it, too, with its picture; undefined where there is none. */
export function methodRow(
  chosen: ChosenView | undefined,
  { isAnyThere, style, machine }: MethodFacts,
  t: AppText,
): ChoiceView {
  const sort = t('BREW_DATA_PREPARATION_METHOD');
  return chosen
    ? {
        ...chosen,
        kind: 'method',
        sort,
        notes: [
          ...(style ? [{ text: t(style) }] : []),
          ...(machine ? [{ text: machine.state, isBusy: machine.isBusy }] : []),
        ],
        state: 'chosen',
      }
    : missingView('method', sort, isAnyThere, t);
}

export interface MillFacts {
  readonly isAnyThere: boolean;
  /** Its burrs are those that are in it now. */
  readonly isBuiltIn: boolean;
  /** The last grind size with the bean and the method, as it is shown; undefined for none. */
  readonly lastGrind?: string;
  /** It was never used with them. */
  readonly isNew: boolean;
}

/** Of several burrs the line names those of the brew. */
export function millRow(
  chosen: ChosenView | undefined,
  { isAnyThere, isBuiltIn, lastGrind, isNew }: MillFacts,
  t: AppText,
): ChoiceView {
  const sort = t('BREW_DATA_MILL');
  if (!chosen) {
    return missingView('mill', sort, isAnyThere, t);
  }
  const { detail: burr } = chosen;
  let text = '';
  if (burr) {
    text = t(isBuiltIn ? 'BREW_HEAD.BUILT_IN' : 'BREW_HEAD.NOT_BUILT_IN', {
      burr,
    });
  } else if (lastGrind) {
    text = t('BREW_HEAD.LAST_GRIND', { grind: lastGrind });
  } else if (isNew) {
    text = t('BREW_HEAD.NEVER_WITH_BEAN');
  }
  return {
    ...chosen,
    kind: 'mill',
    sort,
    notes: text ? [{ text }] : [],
    state: 'chosen',
  };
}
