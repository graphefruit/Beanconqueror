import { ElementRef, inject } from '@angular/core';

import type { SheetKey } from '../../../components/ui/sheet-keys/sheet-keys.component';
import { sentenceOf } from '../../../interfaces/i18n/sentence';
import { EntityChooser } from '../../../services/entity-chooser';
import { appText } from '../../../services/i18n/app-language';
import { offeredBeans } from '../../../stores/beans/bean-choice-rules';
import { ADD_PRESS } from '../../beans/bean-chooser/bean-chooser-keys';
import { swapAt, type Blend } from '../../beans/bean-chooser/blend';
import { BrewEntryState } from '../brew-form/brew-entry-state';
import { BrewFormSources } from '../brew-form/brew-form-sources';
import { weightKey } from '../brew-form/choice-key';
import { FormFocus } from '../brew-form/form-focus';
import { blendOfOpenBrew } from './blend-of-brew';
import { injectChoose } from './choosing';

/** The beans of the open brew, and what goes for both of their sheets. */
export interface BeansOfBrew {
  /** By uuid, the first one leads; '' for one that is gone. */
  readonly inBrew: () => readonly string[];
  /** Only for a brew that is stored already the archive counts: a new one is of a bag in use. */
  readonly withArchive: () => boolean;
  /** Whether there is a bean that is not in the brew yet. */
  readonly hasMore: () => boolean;
  /**
   * The sheet of all of them, where one can be added, swapped or taken out. True where the focus
   * has gone elsewhere, such as to the weight of one that was added, which comes next.
   */
  readonly openAll: () => Promise<boolean>;
}

/** To be called in the injection context of the form. */
export function beansOfOpenBrew(above?: HTMLElement): BeansOfBrew {
  const brew = inject(BrewEntryState);
  const chooser = inject(EntityChooser);
  const { choice } = inject(BrewFormSources);
  const focus = inject(FormFocus);
  const page = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  const t = appText();

  const blend = blendOfOpenBrew();
  const { inBrew } = blend;
  const withArchive = () => brew.entry().stored !== undefined;
  const keys: readonly SheetKey[] = [
    {
      press: ADD_PRESS,
      text: t('BEAN_BLEND.NEW'),
      icon: 'add-outline',
      isAlone: true,
    },
    { press: 'done', text: t('BEAN_BLEND.DONE'), isMain: true },
  ];
  const swap = swapOfOpenBrew(blend, withArchive, above);

  return {
    inBrew,
    withArchive,
    hasMore: () =>
      offeredBeans(choice().beans, {
        chosen: [],
        excluded: inBrew(),
        withArchive: withArchive(),
      }).length > 0,
    openAll: async () => {
      const before = inBrew();
      for (;;) {
        const answer = await chooser.choose(
          'bean',
          { selectedValues: [], showFinished: withArchive(), blend, keys },
          above,
        );
        const at = swapAt(answer?.pressed);
        if (at === undefined) {
          break;
        }
        const isLed = await swap(at);
        if (isLed !== undefined) {
          return isLed;
        }
      }
      const added = inBrew().findIndex((bean) => !before.includes(bean));
      if (added >= 0) {
        focus.leadTo(() => weightKey(page, added));
      }
      return added >= 0;
    },
  };
}

/** Asks what takes the place of a bean; undefined where somebody has gone back. */
function swapOfOpenBrew(
  { inBrew, beans }: Blend,
  withArchive: () => boolean,
  above?: HTMLElement,
): (at: number) => Promise<boolean | undefined> {
  const chooser = inject(EntityChooser);
  const choose = injectChoose(above);
  const t = appText();
  return async (at) => {
    const chosen = await chooser.choose(
      'bean',
      {
        selectedValues: [],
        excluded: inBrew(),
        showFinished: withArchive(),
        title: t('BEAN_BLEND.SWAP_TITLE'),
        lead: sentenceOf(t, 'BEAN_BLEND.SWAP_LEAD', {
          bean: { strong: beans()[at]?.name ?? '' },
        }),
        keys: [{ press: 'back', text: t('BACK') }],
      },
      above,
    );
    return chosen && !chosen.pressed
      ? choose({ of: 'bean', uuid: chosen.uuids[0], at })
      : undefined;
  };
}
