import { ElementRef, inject, Injectable } from '@angular/core';

import { leaveField } from '../../../services/a11y/leave-field';
import { UIToast } from '../../../services/uiToast';
import { AutomaticSave } from './automatic-save';
import { BrewDuties } from './brew-duties';
import { BrewEntryEditor } from './brew-entry-editor';
import { BrewFormLive } from './brew-form-live';
import { BrewFormSave } from './brew-form-save';
import { BREW_SESSION } from './brew-form-session';
import { BrewFormSheets } from './brew-form-sheets';
import { BrewMarking } from './brew-marking';
import { BrewNeeds } from './brew-needs';
import { ChoiceUndo } from './choice-undo';
import { DeviceKeys } from './device-keys';
import { formFoot } from './form-foot';
import { LiveLayer } from './live-layer';
import { ProfileLink } from './profile-link';
import type { Told, ToldAs } from './told';
import { ValueTakes } from './value-takes';

type Actions = {
  readonly [Do in Told['do']]: (told: ToldAs<Do>) => unknown;
};

/**
 * Runs what the parts of the form tell. A new part needs no wire of its own for that, and
 * another screen can host the same parts with it.
 */
@Injectable()
export class BrewFormActions {
  private readonly page = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly session = inject(BREW_SESSION);
  private readonly editor = inject(BrewEntryEditor);
  private readonly sheets = inject(BrewFormSheets);
  private readonly marking = inject(BrewMarking);
  private readonly choice = inject(ChoiceUndo);
  private readonly takes = inject(ValueTakes);
  private readonly devices = inject(DeviceKeys);
  private readonly profile = inject(ProfileLink);
  private readonly live = inject(LiveLayer);
  private readonly liveView = inject(BrewFormLive);
  private readonly saving = inject(BrewFormSave);
  private readonly countdown = inject(AutomaticSave);
  private readonly duties = inject(BrewDuties);
  private readonly needs = inject(BrewNeeds);
  private readonly toasts = inject(UIToast);

  private readonly actions: Actions = {
    enter: ({ field, text, bean }) => this.editor.type(field, text, bean),
    take: (told) => this.takes.take(told),
    target: ({ text }) => this.editor.setTarget(text),
    step: ({ by }) => this.takes.step(by),
    open: ({ sheet, field, bean }) => this.sheets.open(sheet, { field, bean }),
    removeBean: ({ bean }) => {
      this.editor.removeBean(bean);
      return this.sheets.tellOfChoice();
    },
    clock: ({ field, press }) => this.editor.pressClock(field, press),
    press: ({ action }) =>
      this.needs.stops(action) || this.session.press(action),
    device: (told) => this.devices.press(told),
    cups: ({ one }) => this.editor.setOneOfTwoCups(one),
    mark: ({ as, isOn }) => this.marking.mark(as, isOn),
    locked: () =>
      this.toasts.showNoteToast('BREW_HEAD.LOCKED', true, {
        above: formFoot(this.page.nativeElement),
      }),
    undo: () => this.choice.undo(),
    save: () => this.needs.stops('save') || this.saving.save(),
    close: () => this.duties.leave(),
    live: () => this.live.open(),
    graphOnly: () => this.liveView.toggleGraphOnly(),
    photos: () => this.editor.photosChanged(),
    link: () => this.profile.open(),
    notYet: () => this.countdown.stop(),
  };

  public run(told: Told): void {
    this.countdown.stop();
    if (told.do !== 'enter') {
      // A number that is still being typed counts before whatever this does.
      leaveField(this.page.nativeElement);
    }
    this.act(told);
  }

  private act<T extends Told>(told: T): void {
    const action = this.actions[told.do] as (told: T) => unknown;
    void action(told);
  }
}
