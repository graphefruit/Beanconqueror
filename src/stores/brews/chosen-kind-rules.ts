import { difference } from 'lodash';

import { beanPartsOfBrew } from './brew-bean-rules';
import type { DraftChange, DraftValues } from './brew-draft';

/**
 * What the last choice in a brew was, as pure functions: a bean can have gone out of several, and
 * a grinder can have other burrs.
 */

export type ChosenKind =
  'bean' | 'beanGone' | 'method' | 'mill' | 'burrs' | 'source';

/** The bean that the choice has brought, and the one that it has taken away. */
export interface OtherBeans {
  readonly come?: string;
  readonly gone?: string;
}

export function otherBeans(
  before: Readonly<DraftValues>,
  now: Readonly<DraftValues>,
): OtherBeans {
  const [old, chosen] = [before, now].map((values) =>
    beanPartsOfBrew(values).map(({ bean }) => bean),
  );
  const [come] = difference(chosen, old);
  const [gone] = difference(old, chosen);
  return { ...(come && { come }), ...(gone && { gone }) };
}

export function chosenKind(
  { of, before: { values: before } }: DraftChange,
  now: Readonly<DraftValues>,
): ChosenKind {
  switch (of) {
    case 'bean_type':
      return otherBeans(before, now).come ? 'bean' : 'beanGone';
    case 'method_of_preparation':
      return 'method';
    case 'mill':
      return before.mill === now.mill ? 'burrs' : 'mill';
    case 'source':
      return 'source';
  }
}
