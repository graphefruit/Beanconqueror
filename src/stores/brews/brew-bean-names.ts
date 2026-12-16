import {
  BeanPartLabel,
  beanPartsOfBrew,
  BrewBeanFields,
  BrewBeanPart,
  hasBeanParts,
  partLabels,
} from './brew-bean-rules';

/** What a brew shows of one of its beans. */
export interface NamedBean {
  readonly name: string;
  readonly roastingDate?: string;
  readonly roaster?: string;
}

/** Texts only the app knows: translations, date and number formats. */
export interface BrewBeanNameTexts {
  /** A part whose bean is gone or not chosen. */
  readonly none: () => string;
  /** The position of a part, e.g. "Bean 2". */
  readonly numbered: (_number: number) => string;
  readonly date: (_isoDate: string) => string;
  /** The first of three and more beans and how many follow. */
  readonly andMore: (_bean: string, _count: number) => string;
  /** Grams with their unit, e.g. "9 g". */
  readonly grams: (_grams: number) => string;
}

export interface BrewBeanShare {
  /** Uuid of the bean; '' when it is gone or not chosen. */
  readonly bean: string;
  readonly label: string;
  readonly grindWeight: number;
  readonly beanWeightIn?: number;
}

export interface BrewBeansView {
  /** For a title: the bean, "A + B", or "A + 2 more" from three beans on. */
  readonly name: string;
  /** Every bean, for a screen reader and for exports. */
  readonly fullName: string;
  /** The roaster of the bean, or of all beans when they have the same one. */
  readonly roaster: string;
  /** One per bean from two beans on; empty for a single bean. */
  readonly shares: readonly BrewBeanShare[];
  /** "A 9 g, B 9 g"; '' for a single bean. */
  readonly sharesText: string;
  /** The same for the weight of the beans; '' without one. */
  readonly beanWeightInText: string;
}

/** The name of a part and what tells it apart from a bean of the same name. */
export interface PartTitle {
  readonly name: string;
  /** '' when no other bean has the same name. */
  readonly apart: string;
}

function labelTitle(label: BeanPartLabel, texts: BrewBeanNameTexts): PartTitle {
  if (label.name === '') {
    return { name: texts.none(), apart: '' };
  }
  const apart = [
    label.roastingDate ? texts.date(label.roastingDate) : '',
    label.number ? texts.numbered(label.number) : '',
  ].filter((_text) => _text !== '');
  return { name: label.name, apart: apart.join(', ') };
}

/** The names of parts in two pieces, for a place too narrow for both. */
export function partTitles(
  parts: readonly BrewBeanPart[],
  beanOf: (_uuid: string) => NamedBean | undefined,
  texts: BrewBeanNameTexts,
): PartTitle[] {
  return partLabels(parts, beanOf).map((_label) => labelTitle(_label, texts));
}

/** The names of parts, beans of the same name told apart. */
export function partNames(
  parts: readonly BrewBeanPart[],
  beanOf: (_uuid: string) => NamedBean | undefined,
  texts: BrewBeanNameTexts,
): string[] {
  return partTitles(parts, beanOf, texts).map(titleText);
}

/** The name of a part in one piece, e.g. "Ethiopia (01.11.2026)". */
export function titleText(title: PartTitle): string {
  return title.apart === '' ? title.name : `${title.name} (${title.apart})`;
}

/** A single bean, named as before: '' when it is gone. */
export function singleBeanView(bean: NamedBean | undefined): BrewBeansView {
  const name = bean?.name ?? '';
  return {
    name,
    fullName: name,
    roaster: bean?.roaster ?? '',
    shares: [],
    sharesText: '',
    beanWeightInText: '',
  };
}

/**
 * How a brew names its beans and their shares. A single bean is shown as
 * before; from two beans on each part is named, beans of the same name told
 * apart, and a part whose bean is gone keeps its grams.
 */
export function brewBeansView(
  brew: BrewBeanFields,
  beanOf: (_uuid: string) => NamedBean | undefined,
  texts: BrewBeanNameTexts,
): BrewBeansView {
  const parts = hasBeanParts(brew)
    ? beanPartsOfBrew(brew, { has: (_uuid) => beanOf(_uuid) !== undefined })
    : [];
  if (parts.length < 2) {
    return singleBeanView(
      typeof brew.bean === 'string' && brew.bean !== ''
        ? beanOf(brew.bean)
        : undefined,
    );
  }
  const labels = partNames(parts, beanOf, texts);
  const shares: BrewBeanShare[] = parts.map((_part, _i) => {
    const share: {
      bean: string;
      label: string;
      grindWeight: number;
      beanWeightIn?: number;
    } = {
      bean: _part.bean,
      label: labels[_i],
      grindWeight: _part.grind_weight,
    };
    if (_part.bean_weight_in !== undefined) {
      share.beanWeightIn = _part.bean_weight_in;
    }
    return share;
  });
  const roasters = new Set(
    parts.map((_part) =>
      _part.bean === '' ? '' : (beanOf(_part.bean)?.roaster ?? ''),
    ),
  );
  const [roaster] = roasters;
  return {
    name:
      labels.length === 2
        ? `${labels[0]} + ${labels[1]}`
        : texts.andMore(labels[0], labels.length - 1),
    fullName: labels.join(' + '),
    roaster: roasters.size === 1 ? roaster : '',
    shares,
    sharesText: shares
      .map((_share) => `${_share.label} ${texts.grams(_share.grindWeight)}`)
      .join(', '),
    beanWeightInText: shares
      .filter((_share) => _share.beanWeightIn !== undefined)
      .map((_share) => `${_share.label} ${texts.grams(_share.beanWeightIn)}`)
      .join(', '),
  };
}

/** The share of one bean in a brew of several; undefined otherwise. */
export function shareOfBean(
  view: BrewBeansView,
  beanUuid: string,
): BrewBeanShare | undefined {
  return beanUuid === ''
    ? undefined
    : view.shares.find((_share) => _share.bean === beanUuid);
}
