import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  addOutline,
  chevronDownOutline,
  lockClosedOutline,
  warningOutline,
} from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { BusyMarkComponent } from '../../../../components/ui/busy-mark/busy-mark.component';
import { ThumbComponent } from '../../../../components/ui/thumb/thumb.component';
import type { ChoiceView } from './choice-view';

/**
 * A bean, the method or the grinder of a brew as one row, all of which opens its chooser: the
 * picture at its edge, what it is, its name and how it stands. Locked in a brew that is under way
 * it keeps the focus and says so at a tap.
 */
@Component({
  selector: 'app-brew-choice',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BusyMarkComponent, IonIcon, ThumbComponent, TranslatePipe],
  template: `
    @let view = choice();
    <button
      type="button"
      [class]="view.kind"
      [class.open]="view.state !== 'chosen'"
      [attr.aria-haspopup]="locked() ? null : 'dialog'"
      [attr.aria-disabled]="locked() || null"
      (click)="tapped.emit()"
    >
      <app-thumb
        fill
        [icon]="view.picture.icon"
        [image]="view.picture.image"
        [photo]="view.picture.photo"
        [roast]="view.roast ?? 0"
      />
      <span class="words">
        <span class="sort" [class.kept]="sortStays()">{{
          view.sort
        }}</span>&ngsp;
        <span class="name" [class.fresh]="view.fresh">{{
          view.name
        }}</span>&ngsp;
        <span class="notes">
          <span
            class="sort-beside"
            [class.kept]="sortStays()"
            aria-hidden="true"
            >{{ view.sort }}{{ view.notes.length > 0 ? ' · ' : '' }}</span
          >
          @for (note of view.notes; track $index) {
            @if (!$first) {
              <span class="dot" aria-hidden="true"> · </span>
            }
            <span [class]="note.tone">
              @if (note.isBusy) {
                <app-busy-mark size="text" />
              } @else if (note.tone === 'warn') {
                <ion-icon name="warning-outline" aria-hidden="true" />
              }
              {{ note.text }}</span
            >
          }
        </span>
        @if (locked()) {
          <span class="visually-hidden">{{
            'BREW_FIELD.LOCKED' | translate
          }}</span>
        } @else if (view.fresh) {
          <span class="visually-hidden">{{
            'BREW_PLATE.FRESH' | translate
          }}</span>
        }
      </span>
      <ion-icon class="sign" [name]="sign()" aria-hidden="true" />
    </button>
  `,
  styleUrl: './choice-row.component.scss',
})
export class BrewChoiceComponent {
  public readonly choice = input.required<ChoiceView>();
  /** From the tap on "Start" until the shot is over. */
  public readonly locked = input(false, { transform: booleanAttribute });
  /** What it is stands above the name also in a narrow row, where it can tell several apart. */
  public readonly sortStays = input(false, { transform: booleanAttribute });
  public readonly tapped = output();

  protected readonly sign = computed(() => {
    if (this.locked()) {
      return 'lock-closed-outline';
    }
    return this.choice().state === 'noneYet'
      ? 'add-outline'
      : 'chevron-down-outline';
  });

  public constructor() {
    addIcons({
      addOutline,
      chevronDownOutline,
      lockClosedOutline,
      warningOutline,
    });
  }
}
