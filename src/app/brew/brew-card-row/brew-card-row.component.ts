import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';

import { BrewOfRowPipe } from '../../../pipes/brew/brewOfRow';
import { BrewCardRow } from '../../../stores/brews/brew-list-view-rules';
import { BrewCardComponent } from '../brew-card/brew-card.component';
import { BrewDayHeadComponent } from '../brew-day-head/brew-day-head.component';
import { BrewCards } from './brew-cards';

/**
 * A row of a brew list: the heads of its day and month, where it is the
 * first card of them, and the card, wired to the `cards` of the list.
 */
@Component({
  selector: 'app-brew-card-row',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // The heads and the card stay children of the row of the list.
  styles: ':host { display: contents; }',
  imports: [BrewCardComponent, BrewDayHeadComponent, BrewOfRowPipe],
  template: `
    @let shown = row();
    @let list = cards();
    @if (shown.heads; as heads) {
      @if (heads.month; as month) {
        <app-brew-day-head
          kind="month"
          [at]="heads.at"
          [first]="month.first"
          [today]="list.today()"
        />
      }
      <app-brew-day-head
        kind="day"
        [at]="heads.at"
        [count]="heads.count"
        [today]="list.today()"
      />
    }
    @let brew = shown.item | brewOfRow: list.shownWith();
    <app-brew-card
      [attr.data-list-key]="shown.key"
      [brew]="brew"
      [level]="list.level()"
      [expanded]="expanded()"
      [timeOnly]="!!shown.timeOnly"
      [menuOpen]="menuOpen()"
      (toggled)="list.toggle(shown.key)"
      (action)="list.act(brew, $event)"
      (favourite)="list.act(brew, 'TOGGLE_FAVOURITE')"
      (more)="list.more(brew, shown.key)"
    />
  `,
})
export class BrewCardRowComponent {
  public readonly row = input.required<BrewCardRow>();
  public readonly cards = input.required<BrewCards>();

  protected readonly expanded = computed(
    () => this.cards().open() === this.row().key,
  );
  protected readonly menuOpen = computed(
    () => this.cards().menuFor() === this.row().key,
  );
}
