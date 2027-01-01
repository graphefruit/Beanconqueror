import { computed, inject } from '@angular/core';

import { ModalController } from '@ionic/angular';

import {
  inMilliseconds,
  type ClockTime,
} from '../../../brew-session/rules/timer-status';
import { liveMarks } from '../../../components/brews/live/live-chart/live-chart-rules';
import { openSheet } from '../../../components/ui/sheet/open-sheet';
import { appText } from '../../../services/i18n/app-language';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import type { FieldOfKind } from '../../../stores/brews/brew-fields';
import { BrewEntryEditor } from '../brew-form/brew-entry-editor';
import { BrewEntryState } from '../brew-form/brew-entry-state';
import { BREW_SESSION } from '../brew-form/brew-form-session';
import { clockTimeOf, markNotation } from './mark-notation';
import { MarkSheetComponent, type MarkControls } from './mark-sheet.component';
import type { SheetOpener } from './sheet-opener';
import { endOnce } from './until-begun';

/** The marks of a brew, by the field that each of them is stored in. */
const MARKS = {
  coffee_blooming_time: 'bloom',
  coffee_first_drip_time: 'firstDrip',
} as const satisfies Partial<Record<FieldOfKind<'time'>, string>>;

type MarkField = keyof typeof MARKS;

const isMark = (field: string): field is MarkField => field in MARKS;

/** Corrects the time of the bloom or of the first drip while the brew runs. */
export const open: SheetOpener = async ({ field, above }) => {
  if (!isMark(field)) {
    return;
  }
  const controls = controlsOf(field);
  const { moments } = inject(BrewEntryState);
  const had = moments()[MARKS[field]] !== undefined;
  // A machine that begins to count anew takes the marks away.
  const { end, stop } = endOnce(
    () => had && moments()[MARKS[field]] === undefined,
  );
  await openSheet(inject(ModalController), {
    component: MarkSheetComponent,
    props: { controls },
    tablet: inject(TabletLayoutService).tablet(),
    label: controls.name,
    seeThrough: true,
    focus: 'title',
    above,
    end,
  });
  stop();
};

function controlsOf(field: MarkField): MarkControls {
  const text = appText();
  const { clock, measured } = inject(BREW_SESSION);
  const brew = inject(BrewEntryState);
  const editor = inject(BrewEntryEditor);
  const mark = MARKS[field];
  // As the chart names it, which draws none at 0:00.
  const [{ label: name = '' }] = liveMarks(
    { weight: null },
    { [mark]: { seconds: 1, milliseconds: 0 } },
    brew.style(),
    text,
    brew.writing().language,
  );
  const notation = markNotation(field, brew.writing(), text);

  const at = computed(() =>
    inMilliseconds(brew.moments()[mark] ?? clock.now()),
  );
  const found = computed(() => measured()[mark]);
  const put = ({ seconds, milliseconds }: ClockTime) =>
    editor.put(field, {
      [field]: seconds,
      [`${field}_milliseconds`]: milliseconds,
    });
  return {
    name,
    notation,
    at,
    latest: computed(() => {
      // It tells each second, and knows what is behind that.
      clock.seconds();
      return inMilliseconds(clock.now());
    }),
    measured: computed(() => {
      const time = found();
      const isOther = time && inMilliseconds(time) !== at();
      return isOther ? notation.show(inMilliseconds(time)) : undefined;
    }),
    set: (milliseconds) => put(clockTimeOf(milliseconds)),
    setNow: () => put(clock.now()),
    takeMeasured: () => put(found()),
  };
}
