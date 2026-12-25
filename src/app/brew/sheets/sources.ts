import { inject } from '@angular/core';

import { ModalController } from '@ionic/angular';

import { CHOSEN_ROLE } from '../../../components/ui/choice-sheet/choice-sheet.component';
import { QuestionSheetComponent } from '../../../components/ui/question-sheet/question-sheet.component';
import { openSheet } from '../../../components/ui/sheet/open-sheet';
import { appText } from '../../../services/i18n/app-language';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { storedOne } from '../../../stores/brews/brew-choice-rules';
import {
  filledFrom,
  keptWhen,
  prefilledIn,
} from '../../../stores/brews/brew-entry-source-rules';
import { sourceChoices } from '../../../stores/brews/source-choice-rules';
import { grindScaleOf } from '../../../stores/mills/grind-scale';
import { BrewDuties } from '../brew-form/brew-duties';
import { BrewEmptying } from '../brew-form/brew-emptying';
import { BrewEntryEditor } from '../brew-form/brew-entry-editor';
import { BrewEntryState } from '../brew-form/brew-entry-state';
import { BrewFormFacts } from '../brew-form/brew-form-facts';
import { BrewFormSources } from '../brew-form/brew-form-sources';
import { methodView } from '../brew-form/plate/chosen-view-rules';
import type { SheetOpener } from './sheet-opener';
import { EMPTY_ROLE, SourcesSheetComponent } from './sources-sheet.component';
import { untilBegun } from './until-begun';

/** Where the values of the brew come from: an earlier brew, or the draft that it was put aside as. */
export const open: SheetOpener = async () => {
  const { keptAt } = inject(BrewEntryState);
  const about = keptAt() === undefined ? askForSource : askAboutDraft;
  const { end, stop } = untilBegun();
  await about(end);
  stop();
};

/** The earlier brews to take the values from, and the way to have none of them. */
async function askForSource(end: AbortSignal): Promise<void> {
  const brew = inject(BrewEntryState);
  const editor = inject(BrewEntryEditor);
  const emptying = inject(BrewEmptying);
  const facts = inject(BrewFormFacts);
  const stored = inject(BrewFormSources);
  const { draft } = brew.entry();
  const { beans, mills } = stored.choice();

  const choices = sourceChoices({
    brews: stored.brewsOf(brew.method()),
    now: { facts: facts.now(), words: facts.words() },
    scaleOf: (uuid) => grindScaleOf(storedOne(mills, uuid)),
    beanName: (uuid) => storedOne(beans, uuid)?.name,
    words: facts.dayWords(),
  });
  const { data, role } = await openSheet<string>(inject(ModalController), {
    component: SourcesSheetComponent,
    props: {
      choices,
      current: filledFrom(draft)?.brew,
      picture: methodView(facts.method()).picture,
      canEmpty: prefilledIn(draft).length > 0,
    },
    tablet: inject(TabletLayoutService).tablet(),
    flat: true,
    focus: 'title',
    end,
  });
  const chosen = choices.find(({ uuid }) => uuid === data);
  if (role === CHOSEN_ROLE && chosen) {
    editor.chooseSource(chosen.brew);
  } else if (role === EMPTY_ROLE) {
    void emptying.empty();
  }
}

/** It stays until it is saved; whoever wants another brew gives it up. */
async function askAboutDraft(end: AbortSignal): Promise<void> {
  const duties = inject(BrewDuties);
  const text = appText();
  const { keptAt } = inject(BrewEntryState);
  const when = keptWhen(keptAt(), inject(BrewFormFacts).dayWords());
  const answer = await QuestionSheetComponent.ask(
    inject(ModalController),
    {
      title: text('BREW_SOURCE.DRAFT', { when }),
      text: text('BREW_SOURCE.DRAFT_STAYS'),
      answers: [
        { answer: 'anew', text: text('BREW_SOURCE.ANEW') },
        { answer: 'stay', text: text('CLOSE') },
      ],
    },
    { tablet: inject(TabletLayoutService).tablet(), end },
  );
  if (answer === 'anew') {
    void duties.beginAnew();
  }
}
