import { computed, ElementRef, inject, signal } from '@angular/core';

import { ModalController } from '@ionic/angular';

import { openSheet } from '../../../components/ui/sheet/open-sheet';
import { Announcer } from '../../../services/a11y/announcer.service';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import type { HeldRule } from '../../../stores/brews/brew-entry-held';
import { withChosen } from '../../../stores/brews/brew-entry-held-choice-rules';
import type { Choice } from '../../../stores/brews/brew-entry-held-choice-rules';
import {
  withStartStopTaken,
  withSuggestion,
} from '../../../stores/brews/brew-entry-held-value-rules';
import type { ChangedOf } from '../../../stores/brews/changed-value-rules';
import { BrewEntryState } from '../brew-form/brew-entry-state';
import { BrewFormChange } from '../brew-form/brew-form-change';
import { BurrInstalling } from '../brew-form/burr-installing';
import { FormFocus } from '../brew-form/form-focus';
import { APPLY_ROLE, ChangeSheetComponent } from './change-sheet.component';

/** Resolves to true where the focus has gone to the line that tells of it. */
export type Choose = (choice: Choice) => Promise<boolean>;

/** A rule, and then others for the values that somebody takes in the place of their own. */
function ruleOf(choice: Choice, taken: readonly ChangedOf[]): HeldRule {
  return (held, sources) =>
    taken.reduce<ReturnType<HeldRule>>(
      (next, of) => {
        const then =
          next &&
          (of === 'stop'
            ? withStartStopTaken(next.held, sources)
            : withSuggestion(next.held, of));
        return then && { ...next, ...then };
      },
      withChosen(held, choice, sources),
    );
}

/**
 * Makes a choice for the brew. One that moves something else shows that first, and only "Apply"
 * changes the brew and its machine; whatever else closes the sheet leaves both as they are, also
 * a brew that begins meanwhile. To be called in the injection context of the form.
 */
export function injectChoose(above?: HTMLElement): Choose {
  const brew = inject(BrewEntryState);
  const change = inject(BrewFormChange);
  const burrs = inject(BurrInstalling);
  const announcer = inject(Announcer);
  const focus = inject(FormFocus);
  const modals = inject(ModalController);
  const tablet = inject(TabletLayoutService).tablet;
  const page = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  return async (choice) => {
    const taken = signal<readonly ChangedOf[]>([]);
    const rule = computed(() => ruleOf(choice, taken()));
    const told = computed(() => change.wouldBe(rule()));
    // The first one of a brew takes nothing away.
    const asks =
      told()?.isNews === true && told().view.chosen.before !== undefined;
    if (asks) {
      const take = (of: ChangedOf) => {
        const said = told()?.view.kept.find((row) => row.of === of)?.take;
        if (said) {
          taken.update((before) => [...before, of]);
          announcer.announce(said.taken);
        }
      };
      const { role } = await openSheet(modals, {
        component: ChangeSheetComponent,
        props: { change: computed(() => told()?.view), take, asks: true },
        tablet: tablet(),
        focus: 'title',
        ...(above && { above }),
      });
      if (role !== APPLY_ROLE) {
        return false;
      }
    }
    // Without a sheet somebody is still at what was tapped.
    const isDone = brew.change(rule());
    if (isDone && choice.of === 'mill') {
      void burrs.tell();
    }
    const isToldOf = isDone && asks && change.told() !== undefined;
    if (isToldOf) {
      focus.leadTo(
        () =>
          page.querySelector<HTMLElement>('app-note-line button.words') ??
          focus.title(),
      );
    }
    return isToldOf;
  };
}
