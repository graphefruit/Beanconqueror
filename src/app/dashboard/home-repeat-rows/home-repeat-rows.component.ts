import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
} from '@angular/core';

import { IonIcon, IonItem, IonLabel, IonList } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { repeatOutline } from 'ionicons/icons';

import { appTextScale } from '../../../classes/angular/text-scale';
import { ThumbComponent } from '../../../components/ui/thumb/thumb.component';
import { brewLineWraps } from '../../brew/brew-card/brew-card-head';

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
    /* Above the rows of a card (_bq-blocks.scss), which are 48. */
    .bq-rows ion-item {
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

    /* One line: the beans end in "…"; at large text it wraps instead. */
    .line {
      display: flex;
      gap: 0 0.25em;
      margin: 0;
      font-size: var(--bq-type-caption);
      line-height: var(--bq-leading-caption);
      color: var(--bq-text-secondary);
      white-space: nowrap;
    }

    .when {
      flex: none;
      font-variant-numeric: tabular-nums;
    }

    .bean {
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .wraps .line {
      flex-wrap: wrap;
      white-space: normal;
    }

    .wraps .when {
      white-space: nowrap;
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
    <ion-list class="bq-rows" inset [class.wraps]="wraps()">
      @for (row of rows(); track row.key; let last = $last) {
        <ion-item
          button
          [detail]="false"
          [lines]="last ? 'none' : 'full'"
          [attr.data-repeat]="row.key"
          [attr.aria-label]="row.said"
          (click)="chosen.emit(row.key)"
        >
          <app-thumb
            slot="start"
            size="small"
            [icon]="row.icon"
            [image]="row.image"
          />
          <ion-label aria-hidden="true">
            <p class="name">{{ row.name }}</p>
            <p class="line">
              <span class="when">{{ row.when }}</span><span>·</span
              ><span class="bean">{{ row.bean }}</span>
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

  private readonly textScale = appTextScale();
  /** From 130 % text the line wraps, as the line of a brew card. */
  protected readonly wraps = computed(() => brewLineWraps(this.textScale()));

  public constructor() {
    addIcons({ repeatOutline });
  }
}
