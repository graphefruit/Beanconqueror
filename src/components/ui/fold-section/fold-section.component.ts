import { NgTemplateOutlet } from '@angular/common';
import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  input,
  model,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronDownOutline } from 'ionicons/icons';

import { shownLevel } from '../../../app/settings/group/section-title.component';

let nextId = 0;

/**
 * A part of a sheet or a page that stays folded until somebody asks for it: "Frozen · 3 ⌄". The
 * whole row of its heading opens it in place; with `form="card"` on a page this row is a card of
 * its own, with `form="row"` a row from edge to edge of the card it lies in. The heading goes a
 * level down where its page stands below another title. Whoever uses
 * it leaves out what lies in it as long as it is not `expanded`, so that costs nothing before.
 */
@Component({
  selector: 'app-fold-section',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonIcon, NgTemplateOutlet],
  styleUrl: './fold-section.component.scss',
  host: {
    '[class.card]': "form() === 'card'",
    '[class.in-card]': "form() === 'row'",
    '[class.strong]': 'strong()',
  },
  template: `
    <ng-template #key>
      <button
        type="button"
        [attr.aria-expanded]="expanded()"
        [attr.aria-controls]="foldedId"
        (click)="expanded.set(!expanded())"
      >
        @if (icon()) {
          <ion-icon
            [name]="icon()"
            [class.frozen]="tone() === 'frozen'"
            aria-hidden="true"
          />
        }
        <span class="visually-hidden">{{ said() }}</span>
        <span class="text" aria-hidden="true"
          >{{ heading() }}
          @if (count() > 0) {
            <span class="count">· {{ count() }}</span>
          }
          @if (note()) {
            <span class="gap" [class.quiet]="quietNote()">&ngsp;</span
            ><span class="note" [class.quiet]="quietNote()">{{ note() }}</span>
          }
        </span>
        <ion-icon
          class="arrow"
          name="chevron-down-outline"
          aria-hidden="true"
          [class.up]="expanded()"
        />
      </button>
    </ng-template>
    @switch (shownLevel()) {
      @case (2) {
        <h2><ng-container [ngTemplateOutlet]="key" /></h2>
      }
      @case (3) {
        <h3><ng-container [ngTemplateOutlet]="key" /></h3>
      }
      @case (4) {
        <h4><ng-container [ngTemplateOutlet]="key" /></h4>
      }
      @default {
        <h5><ng-container [ngTemplateOutlet]="key" /></h5>
      }
    }
    <div [id]="foldedId" [class.open]="expanded()"><ng-content /></div>
  `,
})
export class FoldSectionComponent {
  public readonly heading = input.required<string>();
  /** Shown from one on; `said` names it at 0, too. */
  public readonly count = input.required<number>();
  /** Heading, count and `note` in words: "Frozen, 3 beans". */
  public readonly said = input.required<string>();
  /** The name of a registered sign before the heading. */
  public readonly icon = input('');
  /** Blue stands for frozen beans and for nothing else. */
  public readonly tone = input<'plain' | 'frozen'>('plain');
  /** A short word with a dot behind the count: "installed". */
  public readonly note = input('');
  /** The word goes without its dot and is as quiet as the count: "archived". */
  public readonly quietNote = input(false);
  /** Leads parts of its own: larger, on a quiet ground. */
  public readonly strong = input(false, { transform: booleanAttribute });
  /** A row of a sheet; on a page a card of its own or a row of a card. */
  public readonly form = input<'sheet' | 'card' | 'row'>('sheet');
  /** The level of its heading where its page stands on its own. */
  public readonly headingLevel = input<2 | 3 | 4>(2);
  public readonly expanded = model(false);

  protected readonly shownLevel = shownLevel(this.headingLevel);
  protected readonly foldedId = `fold-section-${nextId++}`;

  public constructor() {
    addIcons({ chevronDownOutline });
  }
}
