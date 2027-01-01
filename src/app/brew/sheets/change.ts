import { computed, ElementRef, inject, Injector } from '@angular/core';

import { ModalController } from '@ionic/angular';

import { openSheet } from '../../../components/ui/sheet/open-sheet';
import { Announcer } from '../../../services/a11y/announcer.service';
import { focusAfterRender } from '../../../services/a11y/focus-when-shown';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import type { ChangedOf } from '../../../stores/brews/changed-value-rules';
import { BrewEntryEditor } from '../brew-form/brew-entry-editor';
import { BrewFormChange } from '../brew-form/brew-form-change';
import { ChoiceUndo } from '../brew-form/choice-undo';
import { ChangeSheetComponent, UNDO_ROLE } from './change-sheet.component';
import type { SheetOpener } from './sheet-opener';

/**
 * What the last choice has changed, each value with the one before. The line in the form that
 * opens it again has the focus afterwards.
 */
export const open: SheetOpener = async ({ above }) => {
  const { told } = inject(BrewFormChange);
  const editor = inject(BrewEntryEditor);
  const choice = inject(ChoiceUndo);
  const announcer = inject(Announcer);
  const injector = inject(Injector);
  const page = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  const change = computed(() => told()?.view);

  const take = (of: ChangedOf) => {
    const row = change()?.kept.find((kept) => kept.of === of);
    // Gone as the brew has begun in this very moment.
    if (!row?.take) {
      return;
    }
    if (of === 'stop') {
      editor.takeStartStop();
    } else {
      editor.takeSuggestion(of);
    }
    announcer.announce(row.take.taken);
  };
  const { role } = await openSheet(inject(ModalController), {
    component: ChangeSheetComponent,
    props: { change, take },
    tablet: inject(TabletLayoutService).tablet(),
    // The new values lie behind it, and one that is taken over shows there at once.
    seeThrough: true,
    focus: 'title',
    ...(above && { above }),
  });
  editor.choiceTold();
  if (role === UNDO_ROLE) {
    choice.undo();
  } else {
    focusAfterRender(
      injector,
      () =>
        page.querySelector<HTMLElement>('app-note-line button.words') ??
        page.querySelector('h1'),
    );
  }
  return true;
};
