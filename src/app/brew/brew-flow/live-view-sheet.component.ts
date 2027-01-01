import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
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

/** A value of a brew that the view behind the sheet has no room for. */
export interface MoreValue {
  readonly name: string;
  /** "1.32", "0:18", or a dash. */
  readonly text: string;
  /** '' for none, and beside a dash. */
  readonly unit: string;
}

/**
 * What the sheet "View" shows and changes in the live view, or in the large
 * graph of a saved brew, which leaves out what it does not offer.
 */
export interface LiveViewControls {
  /**
   * In the look of the sheets of a brew: its rows lie on the sheet itself, and each curve has a
   * switch, behind a line in its colour.
   */
  readonly inBrew?: boolean;
  /** On top of all, as they change while the sheet is open; left out where there are none. */
  readonly more?: Signal<readonly MoreValue[]>;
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
 * the large graph has the reference curve on top. In a brew that is built anew
 * they are switches behind their line, below the values that the live view
 * leaves out. A change shows at once behind the sheet, which therefore only
 * dims it.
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
  // Its rows have long names, which the blocks of a page let wrap.
  host: { '[class.in-brew]': 'inBrew()', '[class.bq-page]': 'inBrew()' },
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
      @let more = controls().more?.() ?? [];
      @if (more.length) {
        <h2 class="bq-section-title">{{ 'LIVE.MORE_VALUES' | translate }}</h2>
        <dl>
          @for (value of more; track value.name) {
            <div>
              <dt>{{ value.name }}</dt>
              <dd class="bq-figure">
                {{ value.text }}
                @if (value.unit) {
                  <small>{{ value.unit }}</small>
                }
              </dd>
            </div>
          }
        </dl>
      }
      @if (controls().chooseReference && controls().referenceFirst) {
        <ng-container [ngTemplateOutlet]="referenceRow" />
      }
      @let curves = controls().curves();
      @if (curves.length) {
        <h2 class="bq-section-title">{{ 'LIVE.CURVES' | translate }}</h2>
        <ion-list class="bq-rows" inset>
          @for (curve of curves; track curve.key) {
            <ion-item lines="full">
              @if (inBrew()) {
                <ion-toggle
                  justify="space-between"
                  [attr.data-curve]="curve.key"
                  [checked]="curve.visible"
                  (ionChange)="controls().toggleCurve(curve.key)"
                  >{{ curve.name }}</ion-toggle
                >
              } @else {
                <ion-checkbox
                  justify="start"
                  label-placement="end"
                  [attr.data-curve]="curve.key"
                  [checked]="curve.visible"
                  (ionChange)="controls().toggleCurve(curve.key)"
                  >{{ curve.name }}</ion-checkbox
                >
              }
              <span
                [slot]="inBrew() ? 'start' : 'end'"
                class="sample"
                aria-hidden="true"
                [style.border-color]="curve.color"
              ></span>
            </ion-item>
          }
        </ion-list>
      }
      @if (inBrew()) {
        <h2 class="bq-section-title">{{ 'LIVE.GRAPH' | translate }}</h2>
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
  protected readonly inBrew = computed(() => this.controls().inBrew === true);

  /** The reference is chosen in a sheet of its own, so this one goes first. */
  protected async chooseReference(from: EventTarget | null): Promise<void> {
    await this.close(from);
    this.controls().chooseReference?.();
  }

  protected async close(from: EventTarget | null): Promise<void> {
    await (from as HTMLElement | null)?.closest('ion-modal')?.dismiss();
  }
}
