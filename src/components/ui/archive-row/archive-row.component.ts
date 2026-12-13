import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { archiveOutline, chevronForwardOutline } from 'ionicons/icons';

/**
 * The last row of a list of current entries while some are archived:
 * "Archive · 4 methods ›". Choosing it shows the archive.
 */
@Component({
  selector: 'app-archive-row',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonIcon],
  styleUrl: './archive-row.component.scss',
  template: `
    <button
      type="button"
      class="row"
      [attr.aria-label]="say()"
      (click)="opened.emit()"
    >
      <ion-icon name="archive-outline" aria-hidden="true" />
      <span class="text">{{ label() }}</span>
      <ion-icon
        class="chevron"
        name="chevron-forward-outline"
        aria-hidden="true"
      />
    </button>
  `,
})
export class ArchiveRowComponent {
  /** Shown: "Archive · 4 methods". */
  public readonly label = input.required<string>();
  /** Said, without the middle dot: "Archive, 4 methods". */
  public readonly say = input.required<string>();
  public readonly opened = output<void>();

  public constructor() {
    addIcons({ archiveOutline, chevronForwardOutline });
  }
}
