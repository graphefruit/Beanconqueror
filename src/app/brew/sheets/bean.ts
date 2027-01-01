import { inject } from '@angular/core';

import { addIcons } from 'ionicons';
import { addOutline } from 'ionicons/icons';

import { EntityChooser } from '../../../services/entity-chooser';
import { appText } from '../../../services/i18n/app-language';
import { ADD_PRESS } from '../../beans/bean-chooser/bean-chooser-keys';
import { BrewEntryState } from '../brew-form/brew-entry-state';
import { BrewFormFacts } from '../brew-form/brew-form-facts';
import { beansOfOpenBrew } from './beans-of-brew';
import { injectChoose } from './choosing';
import { setUpFirst } from './first-one';
import type { SheetOpener } from './sheet-opener';
import { untilBegun } from './until-begun';

/** The bean of a brew, or all of them where there are several. */
export const open: SheetOpener = async ({ above }) => {
  const first = setUpFirst('bean');
  if (first) {
    await first;
    return false;
  }
  const { end, stop } = untilBegun();
  const isLedElsewhere = await ask(end, above);
  stop();
  return isLedElsewhere;
};

async function ask(
  end: AbortSignal,
  above: HTMLElement | undefined,
): Promise<boolean> {
  const choose = injectChoose(above);
  const chooser = inject(EntityChooser);
  const { inBrew, withArchive, hasMore, openAll } = beansOfOpenBrew(end, above);
  const t = appText();
  addIcons({ addOutline });

  const lastGrind = lastGrindOfBrew();
  const [bean, ...others] = inBrew();
  if (others.length > 0) {
    return openAll();
  }
  const chosen = await chooser.choose(
    'bean',
    {
      selectedValues: bean ? [bean] : [],
      showFinished: withArchive(),
      last: lastGrind,
      keys: [
        ...(hasMore()
          ? [
              {
                press: 'another',
                text: t('BEAN_BLEND.ANOTHER'),
                icon: 'add-outline',
                isAlone: true,
              },
            ]
          : []),
        { press: ADD_PRESS, text: t('BEAN_CHOICE.NEW'), icon: 'add-outline' },
      ],
    },
    above,
    end,
  );
  if (chosen?.pressed === 'another') {
    return openAll();
  }
  if (chosen) {
    await choose({ of: 'bean', uuid: chosen.uuids[0], at: 0 });
  }
  return false;
}

/** What this bean was ground at last with the method and the grinder of the brew, as it is shown. */
function lastGrindOfBrew(): string {
  const facts = inject(BrewFormFacts);
  const { mill_burr } = inject(BrewEntryState).entry().draft.values;
  const mill = facts.mill();
  return mill ? facts.lastGrindOn(mill, mill_burr) : '';
}
