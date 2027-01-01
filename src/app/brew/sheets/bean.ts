import { inject } from '@angular/core';

import { addIcons } from 'ionicons';
import { addOutline } from 'ionicons/icons';

import { EntityChooser } from '../../../services/entity-chooser';
import { appText } from '../../../services/i18n/app-language';
import { ADD_PRESS } from '../../beans/bean-chooser/bean-chooser-keys';
import { beansOfOpenBrew } from './beans-of-brew';
import { injectChoose } from './choosing';
import { setUpFirst } from './first-one';
import type { SheetOpener } from './sheet-opener';

/** The bean of a brew, or all of them where there are several. */
export const open: SheetOpener = async ({ above }) => {
  const first = setUpFirst('bean');
  if (first) {
    await first;
    return undefined;
  }
  const choose = injectChoose(above);
  const chooser = inject(EntityChooser);
  const { inBrew, withArchive, hasMore, openAll } = beansOfOpenBrew(above);
  const t = appText();
  addIcons({ addOutline });

  const [bean, ...others] = inBrew();
  if (others.length > 0) {
    return openAll();
  }
  const chosen = await chooser.choose(
    'bean',
    {
      selectedValues: bean ? [bean] : [],
      showFinished: withArchive(),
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
        { press: ADD_PRESS, text: t('BEAN_BLEND.NEW'), icon: 'add-outline' },
      ],
    },
    above,
  );
  if (chosen?.pressed === 'another') {
    return openAll();
  }
  return chosen && choose({ of: 'bean', uuid: chosen.uuids[0], at: 0 });
};
