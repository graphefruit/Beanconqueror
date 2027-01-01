import { effect, inject, untracked } from '@angular/core';

import { Announcer } from '../../../services/a11y/announcer.service';
import { titleText } from '../../../stores/brews/brew-bean-names';
import { BrewFormFacts } from './brew-form-facts';

/**
 * Says once that a bag has less than the brew takes from it, as somebody has entered that; it
 * stands in the row of the bean. To be called in the injection context of the page.
 */
export function injectStockWarning(): void {
  const facts = inject(BrewFormFacts);
  const announcer = inject(Announcer);
  /** What the form has said, or opened with. */
  let known: ReadonlySet<string> | undefined;
  effect(() => {
    const lacking = facts
      .beans()
      .filter(({ tooMuch }) => tooMuch)
      .map((line) => `${titleText(line)}, ${line.tooMuch}`);
    untracked(() => {
      const news = known && lacking.filter((text) => !known.has(text));
      known = new Set(lacking);
      if (news?.length > 0) {
        announcer.announce(news.join('. '));
      }
    });
  });
}
