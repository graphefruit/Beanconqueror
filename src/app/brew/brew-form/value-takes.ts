import { inject, Injectable } from '@angular/core';

import { BrewEntryEditor } from './brew-entry-editor';
import type { ToldAs } from './told';

/** Values that come from somewhere else than the keyboard: a device, or what the app knows. */
@Injectable()
export class ValueTakes {
  private readonly editor = inject(BrewEntryEditor);

  public take({ field, from, text }: ToldAs<'take'>): void {
    switch (from) {
      case 'suggestion':
        this.editor.takeSuggestion(field);
        return;
      case 'last':
        this.editor.put(field, { [field]: text });
        return;
      case 'scale':
      case 'refractometer':
        // Neither hands over anything yet.
        return;
    }
  }
}
