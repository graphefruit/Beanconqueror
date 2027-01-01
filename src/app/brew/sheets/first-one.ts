import { inject, Injector } from '@angular/core';

import { BrewSetup } from '../../../services/brew-setup.service';
import { BrewEntryEditor } from '../brew-form/brew-entry-editor';
import { BrewFormSources } from '../brew-form/brew-form-sources';
import type { ChoiceKind } from '../brew-form/head/choice-view';
import { offeredKinds } from '../brew-form/head/choice-view-rules';

/**
 * Opens the form of a bean, a method or a grinder where there is none to choose, and chooses what
 * was set up there. False where there is one. To be called in the injection context of the form.
 */
export function setUpFirst(kind: ChoiceKind): false | Promise<true> {
  const injector = inject(Injector);
  const editor = inject(BrewEntryEditor);
  const { choice } = inject(BrewFormSources);
  if (offeredKinds(choice())[kind]) {
    return false;
  }
  const firstOf = () => {
    const { beans, methods, mills } = choice();
    const all = { bean: beans, method: methods, mill: mills }[kind];
    return all.find(({ finished }) => !finished)?.config.uuid;
  };
  const choose = (uuid: string) => {
    switch (kind) {
      case 'bean':
        return editor.chooseBean(uuid);
      case 'method':
        return editor.chooseMethod(uuid);
      case 'mill':
        return editor.chooseMill(uuid);
    }
  };
  const run = async (): Promise<true> => {
    await injector.get(BrewSetup).add(kind === 'method' ? 'preparation' : kind);
    const uuid = firstOf();
    if (uuid) {
      choose(uuid);
    }
    return true;
  };
  return run();
}
