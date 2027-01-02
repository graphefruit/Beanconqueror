import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { archiveOutline, chevronForwardOutline } from 'ionicons/icons';

import { PackPart } from '../../../stores/beans/pack-page-rules';

/** A quiet row below the bags of a card that leads to their page. */
export interface PackWay {
  /** The part of the page it leads to; none for its top. */
  readonly part?: PackPart;
  readonly icon: string;
  readonly shown: string;
  readonly said: string;
}

/** "All bags · 7", "1 bag frozen · 250 g", "2 earlier bags in the archive", a row each. */
@Component({
  selector: 'app-bean-pack-ways',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonIcon],
  styles: `
    :host {
      display: block;
    }

    button {
      display: flex;
      align-items: center;
      gap: var(--bq-space-2);
      width: 100%;
      min-height: var(--bq-touch-target);
      padding: var(--bq-space-1) 0;
      border: 0;
      border-block-start: 1px solid var(--bq-card-line);
      background: none;
      color: var(--bq-text-primary);
      font: inherit;
      font-size: var(--bq-type-group);
      font-weight: 500;
      line-height: 1.4;
      text-align: start;
      cursor: pointer;
    }

    button:focus-visible {
      outline: var(--bq-focus-ring-width) solid var(--bq-focus-ring);
      outline-offset: calc(-1 * var(--bq-focus-ring-width));
    }

    .words {
      flex: 1;
      min-width: 0;
      overflow-wrap: break-word;
    }

    ion-icon {
      flex: none;
      font-size: 1.125rem;
      color: var(--bq-brass);
    }

    .frozen {
      color: var(--bq-ice);
    }

    .arrow {
      color: var(--bq-text-secondary);
    }
  `,
  template: `
    @for (way of ways(); track way.part) {
      <button type="button" (click)="chosen.emit(way.part)">
        <ion-icon
          [name]="way.icon"
          [class.frozen]="way.part === 'frozen'"
          aria-hidden="true"
        />
        <span class="visually-hidden">{{ way.said }}</span>
        <span class="words" aria-hidden="true">{{ way.shown }}</span>
        <ion-icon
          class="arrow"
          name="chevron-forward-outline"
          [flipRtl]="true"
          aria-hidden="true"
        />
      </button>
    }
  `,
})
export class BeanPackWaysComponent {
  public readonly ways = input.required<readonly PackWay[]>();
  public readonly chosen = output<PackPart | undefined>();

  public constructor() {
    addIcons({ archiveOutline, chevronForwardOutline });
  }
}
