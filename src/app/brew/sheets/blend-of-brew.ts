import { computed, inject } from '@angular/core';

import { Announcer } from '../../../services/a11y/announcer.service';
import type { BeanLine } from '../../../stores/brews/bean-line-rules';
import { titleText } from '../../../stores/brews/brew-bean-names';
import {
  beanPartsOfBrew,
  type BrewBeanPart,
} from '../../../stores/brews/brew-bean-rules';
import { amountText } from '../../../stores/core/value-text';
import type { Blend, BlendBean } from '../../beans/bean-chooser/blend';
import { BrewEntryEditor } from '../brew-form/brew-entry-editor';
import { BrewEntryState } from '../brew-form/brew-entry-state';
import { BrewFormFacts } from '../brew-form/brew-form-facts';

/** "Dose 12 g", and what is left of its bag. */
function blendBean(
  line: BeanLine,
  part: BrewBeanPart | undefined,
  { t, language }: ReturnType<BrewFormFacts['words']>,
): BlendBean {
  const dose = part?.grind_weight ?? 0;
  const stock = [line.rest?.short, line.ageShort ?? line.age]
    .filter((text) => !!text)
    .join(' · ');
  return {
    name: titleText(line),
    ...(line.photo && { photo: line.photo }),
    roast: line.roast,
    facts: [
      ...(dose > 0
        ? [
            `${t('BREW_CARD_GRIND_WEIGHT')} ${amountText(dose, 'g', language, 1)}`,
          ]
        : []),
      ...(stock ? [stock] : []),
    ],
  };
}

/** The beans of the open brew for their sheet, where they come and go, and each is said. */
export function blendOfOpenBrew(): Blend {
  const brew = inject(BrewEntryState);
  const facts = inject(BrewFormFacts);
  const editor = inject(BrewEntryEditor);
  const announcer = inject(Announcer);

  const parts = computed(() => beanPartsOfBrew(brew.entry().draft.values));
  const inBrew = computed(() => parts().map(({ bean }) => bean));
  const beans = computed(() =>
    facts
      .beans()
      .map((line, at) => blendBean(line, parts()[at], facts.words())),
  );
  const say = (key: string, bean: string) =>
    announcer.announce(facts.words().t(key, { bean }));
  return {
    beans,
    inBrew,
    add: (uuid) => {
      if (editor.addBean(uuid)) {
        say('BEAN_BLEND.ADDED', beans().at(-1)?.name ?? '');
      }
    },
    remove: (at) => {
      const name = beans()[at]?.name ?? '';
      if (editor.removeBean(at)) {
        say('BEAN_BLEND.REMOVED', name);
      }
    },
  };
}
