import {
  ChangeDetectionStrategy,
  Component,
  input,
  Signal,
} from '@angular/core';

import {
  IonButton,
  IonButtons,
  IonCheckbox,
  IonContent,
  IonHeader,
  IonIcon,
  IonItem,
  IonList,
  IonTitle,
  IonToggle,
  IonToolbar,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { closeOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

/** A curve of the live graph as the sheet lists it. */
export interface LiveCurve {
  /** The key `toggleChartLines` takes. */
  readonly key: string;
  readonly name: string;
  readonly color: string | undefined;
  readonly visible: boolean;
}

/** What the sheet "View" shows and changes in the live view. */
export interface LiveViewControls {
  readonly curves: Signal<readonly LiveCurve[]>;
  readonly graphOnly: Signal<boolean>;
  /** The camera beside the graph; undefined where it is not offered (iOS only). */
  readonly camera: Signal<boolean | undefined>;
  toggleCurve(key: string): void;
  setGraphOnly(on: boolean): void;
  toggleCamera(): void;
  chooseReference(): void;
}

/**
 * The sheet "View" of the live view (V5 T5 point 1): the curves as boxes with
 * a short line in their colour, then "Graph only", the reference graph and
 * the camera on cards of their own. A change shows at once behind the sheet.
 */
@Component({
  selector: 'app-live-view-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    IonButton,
    IonButtons,
    IonCheckbox,
    IonContent,
    IonHeader,
    IonIcon,
    IonItem,
    IonList,
    IonTitle,
    IonToggle,
    IonToolbar,
  ],
  styleUrl: './live-view-sheet.component.scss',
  template: `
    <ion-header class="ion-no-border">
      <ion-toolbar class="bq-head bq-head--sheet">
        <ion-buttons slot="start">
          <ion-button
            class="close"
            [attr.aria-label]="'CLOSE' | translate"
            (click)="close($event.target)"
          >
            <ion-icon
              slot="icon-only"
              name="close-outline"
              aria-hidden="true"
            />
          </ion-button>
        </ion-buttons>
        <ion-title>
          <span role="heading" aria-level="1">{{
            'LIVE.VIEW' | translate
          }}</span>
        </ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content>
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
                ><span class="curve"
                  ><span
                    class="sample"
                    aria-hidden="true"
                    [style.border-color]="curve.color"
                  ></span
                  >{{ curve.name }}</span
                ></ion-checkbox
              >
            </ion-item>
          }
        </ion-list>
      }
      <ion-list class="bq-rows" inset>
        <ion-item>
          <ion-toggle
            justify="space-between"
            data-setting="graphOnly"
            [checked]="controls().graphOnly()"
            (ionChange)="controls().setGraphOnly($event.detail.checked)"
            >{{ 'LIVE.GRAPH_ONLY' | translate }}</ion-toggle
          >
        </ion-item>
      </ion-list>
      <ion-list class="bq-rows" inset>
        <ion-item
          button
          detail="true"
          data-setting="reference"
          (click)="chooseReference($event.target)"
          >{{ 'A11Y.CHOOSE_REFERENCE_GRAPH' | translate }}</ion-item
        >
      </ion-list>
      @let camera = controls().camera();
      @if (camera !== undefined) {
        <ion-list class="bq-rows" inset>
          <ion-item>
            <ion-toggle
              justify="space-between"
              data-setting="camera"
              [checked]="camera"
              (ionChange)="controls().toggleCamera()"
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

  public constructor() {
    addIcons({ closeOutline });
  }

  /** The reference is chosen in a sheet of its own, so this one goes first. */
  protected async chooseReference(from: EventTarget | null): Promise<void> {
    await this.close(from);
    this.controls().chooseReference();
  }

  protected async close(from: EventTarget | null): Promise<void> {
    await (from as HTMLElement | null)?.closest('ion-modal')?.dismiss();
  }
}
