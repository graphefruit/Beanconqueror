import { ElementRef, inject } from '@angular/core';

import { EntityChooser } from '../../../services/entity-chooser';
import { appText } from '../../../services/i18n/app-language';
import { offeredBeans } from '../../../stores/beans/bean-choice-rules';
import { beanPartsOfBrew } from '../../../stores/brews/brew-bean-rules';
import { BrewEntryEditor } from '../brew-form/brew-entry-editor';
import { BrewEntryState } from '../brew-form/brew-entry-state';
import { BrewFormSources } from '../brew-form/brew-form-sources';
import { weightKey } from '../brew-form/choice-key';
import { FormFocus } from '../brew-form/form-focus';

/** The beans of the open brew, and what goes for both of their sheets. */
export interface BeansOfBrew {
  /** By uuid, the first one leads; '' for one that is gone. */
  readonly inBrew: () => readonly string[];
  /** Only for a brew that is stored already the archive counts: a new one is of a bag in use. */
  readonly withArchive: () => boolean;
  /** Whether there is a bean that is not in the brew yet. */
  readonly hasMore: () => boolean;
  /** Asks for one more; true where the focus has gone to its weight, which comes next. */
  readonly addAnother: (above?: HTMLElement) => Promise<boolean>;
}

/** To be called in the injection context of the form. */
export function beansOfOpenBrew(): BeansOfBrew {
  const brew = inject(BrewEntryState);
  const editor = inject(BrewEntryEditor);
  const chooser = inject(EntityChooser);
  const { choice, settings } = inject(BrewFormSources);
  const focus = inject(FormFocus);
  const page = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  const t = appText();

  const inBrew = () =>
    beanPartsOfBrew(brew.entry().draft.values).map(({ bean }) => bean);
  const withArchive = () => brew.entry().stored !== undefined;
  return {
    inBrew,
    withArchive,
    hasMore: () =>
      offeredBeans(choice().beans, {
        chosen: [],
        excluded: inBrew(),
        withFrozen: settings().freeze_coffee_beans,
        withArchive: withArchive(),
      }).length > 0,
    addAnother: async (above) => {
      const chosen = await chooser.choose(
        'bean',
        {
          selectedValues: [],
          excluded: inBrew(),
          showFinished: withArchive(),
          title: t('BEAN_CHOICE.ANOTHER'),
        },
        above,
      );
      if (!chosen || !editor.addBean(chosen.uuids[0])) {
        return false;
      }
      const at = inBrew().length - 1;
      focus.leadTo(() => weightKey(page, at));
      return true;
    },
  };
}
