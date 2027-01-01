import { inject } from '@angular/core';

import type { SuggestedBrewField } from '../../../brew-session/rules/brewSuggestions';
import type { Suggest } from '../../../interfaces/suggestion/iSuggestion';
import { suggestedTexts } from '../../../stores/core/text-suggestions';
import { BrewFormSources } from './brew-form-sources';

/** From earlier brews, which are looked through only as such a field gets the focus. */
export function brewSuggestions(): Readonly<
  Record<SuggestedBrewField, Suggest>
> {
  const stored = inject(BrewFormSources);
  const of =
    (field: SuggestedBrewField): Suggest =>
    (typed, limit) =>
      suggestedTexts(stored.textsOf(field), typed, limit);
  return {
    pressure_profile: of('pressure_profile'),
    coffee_type: of('coffee_type'),
  };
}
