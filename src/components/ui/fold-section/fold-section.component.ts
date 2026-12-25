import {
  ChangeDetectionStrategy,
  Component,
  input,
  model,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronDownOutline } from 'ionicons/icons';

let nextId = 0;

/**
 * A part of a sheet that stays folded until somebody asks for it: "Frozen · 3 ⌄". The whole row
 * of its heading opens it in place. Whoever uses it leaves out what lies in it as long as it is
 * not `expanded`, so that costs nothing before.
 */
@Component({
  selector: 'app-fold-section',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonIcon],
  styleUrl: './fold-section.component.scss',
  template: `
    <h2>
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
          >{{ heading() }} <span class="count">· {{ count() }}</span></span
        >
        <ion-icon
          class="arrow"
          name="chevron-down-outline"
          aria-hidden="true"
          [class.up]="expanded()"
        />
      </button>
    </h2>
    <div [id]="foldedId"><ng-content /></div>
  `,
})
export class FoldSectionComponent {
  public readonly heading = input.required<string>();
  public readonly count = input.required<number>();
  /** Heading and count in words: "Frozen, 3 beans". */
  public readonly said = input.required<string>();
  /** The name of a registered sign before the heading. */
  public readonly icon = input('');
  /** Blue stands for frozen beans and for nothing else. */
  public readonly tone = input<'plain' | 'frozen'>('plain');
  public readonly expanded = model(false);

  protected readonly foldedId = `fold-section-${nextId++}`;

  public constructor() {
    addIcons({ chevronDownOutline });
  }
}
