import { NgTemplateOutlet } from '@angular/common';
import {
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
 * its own. The heading goes a level down where its page stands below another title. Whoever uses
 * it leaves out what lies in it as long as it is not `expanded`, so that costs nothing before.
 */
@Component({
  selector: 'app-fold-section',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonIcon, NgTemplateOutlet],
  styleUrl: './fold-section.component.scss',
  host: { '[class.card]': "form() === 'card'" },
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
          >{{ heading() }} <span class="count">· {{ count() }}</span>
          @if (note()) {
            &ngsp;<span class="note">{{ note() }}</span>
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
  public readonly count = input.required<number>();
  /** Heading, count and `note` in words: "Frozen, 3 beans". */
  public readonly said = input.required<string>();
  /** The name of a registered sign before the heading. */
  public readonly icon = input('');
  /** Blue stands for frozen beans and for nothing else. */
  public readonly tone = input<'plain' | 'frozen'>('plain');
  /** A short word with a dot behind the count: "installed". */
  public readonly note = input('');
  /** A row of a sheet, or of a card on a page; or a card of its own on a page. */
  public readonly form = input<'sheet' | 'card'>('sheet');
  /** The level of its heading where its page stands on its own. */
  public readonly headingLevel = input<2 | 3 | 4>(2);
  public readonly expanded = model(false);

  protected readonly shownLevel = shownLevel(this.headingLevel);
  protected readonly foldedId = `fold-section-${nextId++}`;

  public constructor() {
    addIcons({ chevronDownOutline });
  }
}
