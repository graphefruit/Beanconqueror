import { inject } from '@angular/core';

import { addIcons } from 'ionicons';
import { addOutline } from 'ionicons/icons';

import type { SheetKey } from '../../../components/ui/sheet-keys/sheet-keys.component';
import { EntityChooser } from '../../../services/entity-chooser';
import { appText } from '../../../services/i18n/app-language';
import { storedOne } from '../../../stores/brews/brew-choice-rules';
import { BrewEntryEditor } from '../brew-form/brew-entry-editor';
import { BrewFormSources } from '../brew-form/brew-form-sources';
import { beansOfOpenBrew } from './beans-of-brew';
import { injectChoose } from './choosing';
import { setUpFirst } from './first-one';
import type { SheetOpener } from './sheet-opener';

/** The bean of a brew, or another one in the place of one of several. */
export const open: SheetOpener = async ({ bean: at = 0, above }) => {
  const first = setUpFirst('bean');
  if (first) {
    await first;
    return undefined;
  }
  const editor = inject(BrewEntryEditor);
  const choose = injectChoose(above);
  const chooser = inject(EntityChooser);
  const { beans: stored } = inject(BrewFormSources).choice();
  const { inBrew, withArchive, hasMore, addAnother } = beansOfOpenBrew();
  const t = appText();
  addIcons({ addOutline });

  const beans = inBrew();
  const bean = beans[at];
  const isOneOfSeveral = beans.length > 1;
  const keys: SheetKey<'another' | 'remove'>[] = [];
  if (isOneOfSeveral) {
    keys.push({
      press: 'remove',
      text: t('BEAN_CHOICE.REMOVE'),
      said: t('A11Y.BREW_BEAN_PART_REMOVE', {
        bean: storedOne(stored, bean)?.name ?? '',
      }),
    });
  }
  if (hasMore()) {
    keys.push({
      press: 'another',
      text: t('BEAN_CHOICE.ANOTHER'),
      said: t('A11Y.BREW_USE_ANOTHER_BEAN'),
      icon: 'add-outline',
    });
  }
  const chosen = await chooser.choose(
    'bean',
    {
      selectedValues: bean ? [bean] : [],
      excluded: beans.filter((_, index) => index !== at),
      showFinished: withArchive(),
      title: isOneOfSeveral
        ? t('BEAN_CHOICE.CHOOSE_NTH', { number: at + 1 })
        : t('BREW_BEAN_PART_CHOOSE'),
      keys,
    },
    above,
  );
  if (chosen?.pressed === 'another') {
    return addAnother(above);
  } else if (chosen?.pressed === 'remove') {
    editor.removeBean(at);
  } else if (chosen) {
    return choose({ of: 'bean', uuid: chosen.uuids[0], at });
  }
  return undefined;
};
