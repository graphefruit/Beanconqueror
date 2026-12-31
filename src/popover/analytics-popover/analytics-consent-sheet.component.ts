import { ChangeDetectionStrategy, Component, computed } from '@angular/core';

import {
  IonButton,
  IonContent,
  IonFooter,
  ModalController,
} from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { SheetEdgeComponent } from '../../components/ui/sheet-edge/sheet-edge.component';
import { SheetHeadComponent } from '../../components/ui/sheet-head/sheet-head.component';
import { closeSheet, openSheet } from '../../components/ui/sheet/open-sheet';
import { appText } from '../../services/i18n/app-language';
import { textParagraphs } from '../../stores/core/text-paragraphs';

/** The role the sheet closes with when analytics is to be turned on. */
const CONSENTED = 'consented';

/**
 * Asked before analytics is turned on in the settings: the text of the
 * analytics question, "Activate" as the main answer and "Cancel". Turning
 * it off needs no question.
 */
@Component({
  selector: 'app-analytics-consent-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    SheetEdgeComponent,
    SheetHeadComponent,
    TranslatePipe,
    IonButton,
    IonContent,
    IonFooter,
  ],
  // The paragraphs look as on the page of the question.
  styleUrl: './analytics-page.scss',
  styles: `
    ion-content {
      --padding-top: 0;
    }

    .choices {
      display: flex;
      flex-direction: column;
      gap: var(--bq-space-3);
      padding: var(--bq-space-2) var(--bq-gutter) var(--bq-space-4);
    }

    /* Full width, also in the tablet dialog: a block button there keeps
       a limited width in the middle (app.scss). */
    .choices ion-button {
      width: 100%;
    }
  `,
  template: `
    <app-sheet-head
      [title]="'ANALYTICS.TURN_ON_TITLE' | translate"
      (closed)="close($event)"
    />
    <ion-content class="ion-padding">
      <app-sheet-edge />
      @for (paragraph of paragraphs(); track $index) {
        <p class="text bq-measure">{{ paragraph }}</p>
      }
    </ion-content>
    <ion-footer class="ion-no-border">
      <div class="choices">
        <ion-button
          class="bq-primary"
          color="accent"
          (click)="close($event.target, true)"
        >
          {{ 'ACTIVATE' | translate }}
        </ion-button>
        <ion-button
          class="bq-secondary"
          fill="outline"
          (click)="close($event.target)"
        >
          {{ 'CANCEL' | translate }}
        </ion-button>
      </div>
    </ion-footer>
  `,
})
export class AnalyticsConsentSheetComponent {
  private readonly text = appText();

  protected readonly paragraphs = computed(() =>
    textParagraphs(this.text('ANALYTICS_INFORMATION_DESCRIPTION')),
  );

  /** Resolves true only for "Activate", not for Cancel, ✕ or a tap beside. */
  public static async ask(
    modalController: ModalController,
    tablet: boolean,
  ): Promise<boolean> {
    const { role } = await openSheet(modalController, {
      component: AnalyticsConsentSheetComponent,
      props: {},
      tablet,
    });
    return role === CONSENTED;
  }

  protected close(from: EventTarget | null, consented = false): void {
    void closeSheet(from, undefined, consented ? CONSENTED : 'cancel');
  }
}
