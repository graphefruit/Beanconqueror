import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { documentTextOutline, qrCodeOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { rollsAwayUnderBar } from '../../../components/header/rolling-heads';
import { largeTextOfApp } from '../../../components/ui/cell-grid/large-text';

/** Roles the page closes with to start the scan or the import from photos instead. */
export const BEAN_FORM_SCAN_ROLE = 'scan';
export const BEAN_FORM_AI_ROLE = 'ai';

/**
 * In the head of an empty bean the ways that fill it in, "Scan" and, where it is offered,
 * "AI import": a picture and a name would say nothing there.
 */
@Component({
  selector: 'app-bean-quick-start',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonIcon, TranslatePipe],
  host: { class: 'bq-on-head', '[class.large]': 'large()' },
  template: `
    <button
      type="button"
      class="bq-outline-pill bq-outline-pill-key"
      (click)="chosen.emit(scanRole)"
    >
      <ion-icon name="qr-code-outline" aria-hidden="true" />{{
        'BEAN_PAGE_SCAN' | translate
      }}
    </button>
    @if (aiImport()) {
      <button
        type="button"
        class="bq-outline-pill bq-outline-pill-key"
        (click)="chosen.emit(aiRole)"
      >
        <ion-icon name="document-text-outline" aria-hidden="true" />{{
          'BEAN_PAGE_AI_IMPORT' | translate
        }}
      </button>
    }
  `,
  styleUrl: './bean-quick-start.component.scss',
})
export class BeanQuickStartComponent {
  public readonly aiImport = input(false);
  /** The role of the way that was chosen. */
  public readonly chosen = output<string>();

  /** Whether it has rolled away under the bar. */
  public readonly rolled = rollsAwayUnderBar(this).rolled;
  protected readonly large = largeTextOfApp();
  protected readonly scanRole = BEAN_FORM_SCAN_ROLE;
  protected readonly aiRole = BEAN_FORM_AI_ROLE;

  public constructor() {
    addIcons({ documentTextOutline, qrCodeOutline });
  }
}
