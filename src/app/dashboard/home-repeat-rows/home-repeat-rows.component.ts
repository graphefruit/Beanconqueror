import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';

import { IonIcon, IonItem, IonLabel, IonList } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { repeatOutline } from 'ionicons/icons';

import { ThumbComponent } from '../../../components/ui/thumb/thumb.component';

/** A row of "Repeat" as it is shown and said. */
export interface RepeatRowView {
  /** The uuid of the brew. */
  readonly key: string;
  /** The method. */
  readonly name: string;
  /** "Today 08:14". */
  readonly when: string;
  /** The beans of the brew. */
  readonly bean: string;
  /** "Kiambu AA archived": a bean to choose anew, or nothing. */
  readonly note: string;
  /** The name of the button. */
  readonly said: string;
  readonly icon: string;
  readonly image?: string;
}

/**
 * The rows of "Repeat" on Home and in its sheet "All": per method the
 * picture, its name, when and with which beans it was brewed last, a bean
 * to choose anew, and the sign of repeating. A tap repeats the brew.
 */
@Component({
  selector: 'app-home-repeat-rows',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonList, IonItem, IonLabel, IonIcon, ThumbComponent],
  styles: `
    ion-item {
      --min-height: 64px;
    }

    ion-label {
      margin-block: var(--bq-space-2);
    }

    .name {
      margin: 0;
      font-size: var(--bq-type-body);
      font-weight: 600;
      line-height: var(--bq-leading-body);
      color: var(--bq-text-primary);
    }

    .line {
      display: flex;
      flex-wrap: wrap;
      gap: 0 0.25em;
      margin: 0;
      font-size: var(--bq-type-caption);
      line-height: var(--bq-leading-caption);
      color: var(--bq-text-secondary);
      white-space: normal;
    }

    .when {
      white-space: nowrap;
      font-variant-numeric: tabular-nums;
    }

    .note {
      margin: 0;
      font-size: var(--bq-type-caption);
      line-height: var(--bq-leading-caption);
      color: var(--bq-text-placeholder);
      white-space: normal;
    }

    .sign {
      flex: none;
      font-size: 20px;
      color: var(--bq-text-secondary);
    }
  `,
  template: `
    <ion-list class="bq-rows" inset>
      @for (row of rows(); track row.key; let last = $last) {
        <ion-item
          button
          [detail]="false"
          [lines]="last ? 'none' : 'full'"
          [attr.data-repeat]="row.key"
          [attr.aria-label]="row.said"
          (click)="chosen.emit(row.key)"
        >
          <app-thumb slot="start" [icon]="row.icon" [image]="row.image" />
          <ion-label aria-hidden="true">
            <p class="name">{{ row.name }}</p>
            <p class="line">
              <span class="when">{{ row.when }}</span><span>·</span
              ><span>{{ row.bean }}</span>
            </p>
            @if (row.note) {
              <p class="note">{{ row.note }}</p>
            }
          </ion-label>
          <ion-icon
            slot="end"
            class="sign"
            name="repeat-outline"
            aria-hidden="true"
          />
        </ion-item>
      }
    </ion-list>
  `,
})
export class HomeRepeatRowsComponent {
  public readonly rows = input.required<readonly RepeatRowView[]>();
  /** The uuid of the brew of the row tapped. */
  public readonly chosen = output<string>();

  public constructor() {
    addIcons({ repeatOutline });
  }
}
