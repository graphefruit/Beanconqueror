import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  input,
  Signal,
} from '@angular/core';

import {
  IonCheckbox,
  IonContent,
  IonItem,
  IonLabel,
  IonList,
  IonToggle,
} from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import type { LiveCurve } from '../../../components/brews/brew-brewing-graph/live-series-state';
import { SheetEdgeComponent } from '../../../components/ui/sheet-edge/sheet-edge.component';
import { SheetHeadComponent } from '../../../components/ui/sheet-head/sheet-head.component';

/**
 * What the sheet "View" shows and changes in the live view, or in the large
 * graph of a saved brew, which leaves out what it does not offer.
 */
export interface LiveViewControls {
  readonly curves: Signal<readonly LiveCurve[]>;
  /** "Graph only"; undefined where no values stand beside the graph. */
  readonly graphOnly?: Signal<boolean>;
  /** The camera beside the graph; undefined where it is not offered (iOS only). */
  readonly camera?: Signal<boolean | undefined>;
  toggleCurve(key: string): void;
  setGraphOnly?(on: boolean): void;
  toggleCamera?(): void;
  /** Undefined where no reference can be chosen. */
  chooseReference?(): void;
  /** What "Choose reference curve" shows now, e.g. "None"; said with it. */
  readonly reference?: Signal<string>;
  /**
   * The large graph lists "Choose reference curve" first: below up to seven
   * curves it would lie under the fold of the sheet.
   */
  readonly referenceFirst?: boolean;
}

/**
 * The sheet "View" of the live view and of the large graph: the curves as
 * boxes with a short line in their colour after the name, then "Graph only",
 * the reference curve and the camera on cards of their own, where offered;
 * the large graph has the reference curve on top. A change shows at once
 * behind the sheet, which therefore only dims it.
 */
@Component({
  selector: 'app-live-view-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    IonCheckbox,
    IonContent,
    IonItem,
    IonLabel,
    IonList,
    IonToggle,
    NgTemplateOutlet,
    SheetEdgeComponent,
    SheetHeadComponent,
  ],
  styleUrl: './live-view-sheet.component.scss',
  template: `
    <app-sheet-head
      [title]="'LIVE.VIEW' | translate"
      (closed)="close($event)"
    />
    <ng-template #referenceRow>
      <ion-list class="bq-rows" inset>
        <ion-item
          button
          detail="true"
          data-setting="reference"
          data-sr-focus
          (click)="chooseReference($event.target)"
          ><ion-label
            >{{ 'A11Y.CHOOSE_REFERENCE_GRAPH' | translate }}
            @if (controls().reference?.(); as value) {
              <p class="value">{{ value }}</p>
            }
          </ion-label></ion-item
        >
      </ion-list>
    </ng-template>
    <ion-content>
      <app-sheet-edge />
      @if (controls().chooseReference && controls().referenceFirst) {
        <ng-container [ngTemplateOutlet]="referenceRow" />
      }
      @let curves = controls().curves();
      @if (curves.length) {
        <h2 class="bq-section-title">{{ 'LIVE.CURVES' | translate }}</h2>
        <ion-list class="bq-rows" inset>
          @for (curve of curves; track curve.key) {
            <ion-item lines="full">
              <ion-checkbox
                justify="start"
                label-placement="end"
                [attr.data-curve]="curve.key"
                [checked]="curve.visible"
                (ionChange)="controls().toggleCurve(curve.key)"
                >{{ curve.name }}</ion-checkbox
              >
              <span
                slot="end"
                class="sample"
                aria-hidden="true"
                [style.border-color]="curve.color"
              ></span>
            </ion-item>
          }
        </ion-list>
      }
      @let graphOnly = controls().graphOnly?.();
      @if (graphOnly !== undefined) {
        <ion-list class="bq-rows" inset>
          <ion-item>
            <ion-toggle
              justify="space-between"
              data-setting="graphOnly"
              [checked]="graphOnly"
              (ionChange)="controls().setGraphOnly?.($event.detail.checked)"
              >{{ 'LIVE.GRAPH_ONLY' | translate }}</ion-toggle
            >
          </ion-item>
        </ion-list>
      }
      @if (controls().chooseReference && !controls().referenceFirst) {
        <ng-container [ngTemplateOutlet]="referenceRow" />
      }
      @let camera = controls().camera?.();
      @if (camera !== undefined) {
        <ion-list class="bq-rows" inset>
          <ion-item>
            <ion-toggle
              justify="space-between"
              data-setting="camera"
              [checked]="camera"
              (ionChange)="controls().toggleCamera?.()"
              >{{ 'LIVE.CAMERA' | translate }}</ion-toggle
            >
          </ion-item>
        </ion-list>
      }
    </ion-content>
  `,
})
export class LiveViewSheetComponent {
  public readonly controls = input.required<LiveViewControls>();

  /** The reference is chosen in a sheet of its own, so this one goes first. */
  protected async chooseReference(from: EventTarget | null): Promise<void> {
    await this.close(from);
    this.controls().chooseReference?.();
  }

  protected async close(from: EventTarget | null): Promise<void> {
    await (from as HTMLElement | null)?.closest('ion-modal')?.dismiss();
  }
}
