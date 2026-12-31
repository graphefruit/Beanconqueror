import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  Injector,
  input,
} from '@angular/core';

import {
  IonButton,
  IonContent,
  IonFooter,
  ModalController,
} from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { focusAfterRender } from '../../services/a11y/focus-when-shown';
import { largeTextOf } from '../ui/cell-grid/large-text';
import { SheetEdgeComponent } from '../ui/sheet-edge/sheet-edge.component';
import { SheetHeadComponent } from '../ui/sheet-head/sheet-head.component';
import { closeSheet, openSheet } from '../ui/sheet/open-sheet';

/**
 * Says why something did not work and where to go on, with "Ok": an alert
 * dialog named after its title, which takes the focus.
 */
@Component({
  selector: 'app-notice-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    TranslatePipe,
    IonButton,
    IonContent,
    IonFooter,
    SheetEdgeComponent,
    SheetHeadComponent,
  ],
  styles: `
    ion-content {
      --padding-top: 0;
      --padding-bottom: var(--bq-space-6);
    }

    p {
      margin: 0 0 var(--bq-space-3);
      line-height: var(--bq-leading-body);
    }

    p:focus-visible {
      outline: var(--bq-focus-ring-width) solid var(--bq-focus-ring);
      outline-offset: var(--bq-focus-ring-offset);
    }

    ion-button {
      min-height: var(--bq-touch-target);
      margin: 0;
    }
  `,
  template: `
    <app-sheet-head [title]="title()" (closed)="close($event)" />
    <ion-content class="ion-padding">
      <app-sheet-edge />
      <!-- At large text the words may scroll: then the keys reach them too. -->
      <p
        class="bq-measure"
        [attr.tabindex]="large() ? 0 : null"
        [attr.role]="large() ? 'region' : null"
        [attr.aria-label]="large() ? title() : null"
      >
        {{ text() }}
      </p>
    </ion-content>
    <ion-footer class="ion-no-border">
      <div class="bq-sheet-foot">
        <ion-button
          class="bq-primary"
          color="accent"
          expand="block"
          (click)="close($event.target)"
          >{{ 'OK' | translate }}</ion-button
        >
      </div>
    </ion-footer>
  `,
})
export class NoticeSheetComponent {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  /** Translated by the opener, who names the dialog with it. */
  public readonly title = input.required<string>();
  public readonly text = input.required<string>();
  protected readonly large = largeTextOf(() => this.host.nativeElement);

  public constructor() {
    focusAfterRender(inject(Injector), () =>
      this.host.nativeElement.querySelector<HTMLElement>('app-sheet-head h1'),
    );
  }

  /** Opens the sheet, a dialog on a tablet; resolves once it is closed. */
  public static async show(
    modalController: ModalController,
    tablet: boolean,
    title: string,
    text: string,
  ): Promise<void> {
    await openSheet(modalController, {
      component: NoticeSheetComponent,
      props: { title, text },
      tablet,
      label: title,
      alert: true,
    });
  }

  protected async close(from: EventTarget | null): Promise<void> {
    await closeSheet(from);
  }
}
