import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';

import { GroupHeadComponent } from '../../../components/ui/group-head/group-head.component';
import { BrewOfRowPipe } from '../../../pipes/brew/brewOfRow';
import { BrewSegment } from '../../../stores/brews/brew-list-rules';
import { BrewCardRow } from '../../../stores/brews/brew-list-view-rules';
import { BrewCardComponent } from '../brew-card/brew-card.component';
import { BrewDayHeadComponent } from '../brew-day-head/brew-day-head.component';
import { BrewCards } from './brew-cards';

/** The words of the head of each state: "Archived", said "Archived, 3 brews". */
export type BrewStateHeads = Readonly<
  Record<BrewSegment, { readonly label: string; readonly say: string }>
>;

/**
 * A row of a brew list: the head of its state, where it is the first card
 * of it and the list shows several (`stateHeads`), the heads of its day and
 * month, where it is the first card of them, and the card, wired to the
 * `cards` of the list.
 */
@Component({
  selector: 'app-brew-card-row',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    /* The heads and the card stay children of the row of the list. */
    :host {
      display: contents;
    }

    /* The head of a state lines up with the heads of the days below it. */
    app-group-head {
      padding-inline: calc(var(--bq-gutter) + var(--bq-space-1));
    }
  `,
  imports: [
    BrewCardComponent,
    BrewDayHeadComponent,
    BrewOfRowPipe,
    GroupHeadComponent,
  ],
  template: `
    @let shown = row();
    @let list = cards();
    @if (shown.head; as head) {
      @if (stateHeads(); as words) {
        <app-group-head
          [label]="words[head.state].label"
          [count]="head.count"
          [say]="words[head.state].say"
          [dense]="list.level() === 'compact'"
        />
      }
    }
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
  /** The words of the heads of the states; a list of one state has none. */
  public readonly stateHeads = input<BrewStateHeads>();

  protected readonly expanded = computed(
    () => this.cards().open() === this.row().key,
  );
  protected readonly menuOpen = computed(
    () => this.cards().menuFor() === this.row().key,
  );
}
