import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { IonContent } from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { PiecesComponent } from '../../../components/ui/pieces/pieces.component';
import { SheetEdgeComponent } from '../../../components/ui/sheet-edge/sheet-edge.component';
import { SheetHeadComponent } from '../../../components/ui/sheet-head/sheet-head.component';
import { closeSheet } from '../../../components/ui/sheet/open-sheet';
import { CopyRow } from '../../../stores/roasts/roast-rules';

/** What the roasted bean takes over when the roast is saved, to read. */
@Component({
  selector: 'app-roast-copy-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    IonContent,
    PiecesComponent,
    SheetEdgeComponent,
    SheetHeadComponent,
  ],
  template: `
    <app-sheet-head
      [title]="'ROAST_BECOMES' | translate"
      (closed)="close($event)"
    />
    <ion-content>
      <app-sheet-edge />
      <p class="lead">{{ 'ROAST_BECOMES_DESCRIPTION' | translate }}</p>
      <dl class="rows">
        @for (row of rows(); track row.label) {
          <div class="row">
            <dt>{{ row.label | translate }}</dt>
            <dd>
              @if (row.key) {
                {{ row.key | translate: row.params }}
              } @else if (row.pieces?.length) {
                <app-pieces [pieces]="row.pieces" />
              } @else {
                {{ row.text || '–' }}
              }
              @if (row.note) {
                <span class="note">{{ row.note | translate }}</span>
              }
            </dd>
          </div>
        }
      </dl>
    </ion-content>
  `,
  styles: `
    .lead {
      margin: 0;
      padding: var(--bq-space-2) var(--bq-gutter);
      font-size: var(--bq-type-caption);
      line-height: var(--bq-leading-caption);
      color: var(--bq-text-secondary);
    }

    .rows {
      margin: 0;
      padding: 0 0 var(--bq-space-4);
    }

    .row {
      display: flex;
      flex-wrap: wrap;
      gap: var(--bq-space-1) var(--bq-space-3);
      padding: var(--bq-space-2) var(--bq-gutter);
      border-block-start: 1px solid var(--bq-border-subtle);
    }

    dt {
      flex: 1 1 8em;
      color: var(--bq-text-secondary);
    }

    dd {
      flex: 2 1 12em;
      margin: 0;
      font-weight: 600;
      overflow-wrap: break-word;
    }

    .note {
      display: block;
      font-size: var(--bq-type-caption);
      line-height: var(--bq-leading-caption);
      font-weight: 400;
      color: var(--bq-text-secondary);
    }
  `,
})
export class RoastCopySheetComponent {
  public readonly rows = input.required<readonly CopyRow[]>();

  protected close(from: EventTarget | null): Promise<void> {
    return closeSheet(from);
  }
}
