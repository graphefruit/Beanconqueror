import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { archiveOutline, chevronForwardOutline } from 'ionicons/icons';

import { largeTextOfApp } from '../cell-grid/large-text';
import { PiecesComponent } from '../pieces/pieces.component';

/**
 * The last row of a list of current entries while some are archived:
 * "Archive · 4 methods ›". Choosing it shows the archive.
 */
@Component({
  selector: 'app-archive-row',
  host: { '[class.large]': 'large()' },
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonIcon, PiecesComponent],
  styleUrl: './archive-row.component.scss',
  template: `
    <button
      type="button"
      class="row"
      [attr.aria-label]="say()"
      (click)="opened.emit()"
    >
      <ion-icon name="archive-outline" aria-hidden="true" />
      @if (large()) {
        <!-- In one piece, and the number may leave its word, which so keeps one line. -->
        <span class="text">{{ plain() }}</span>
      } @else {
        <app-pieces class="text" [pieces]="parts()" />
      }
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
  /** Its pieces, so the dot never hangs at the end of a line. */
  protected readonly parts = computed(() => this.label().split(/\s*·\s*/u));

  protected readonly plain = computed(() =>
    this.label().replaceAll('\u00a0', ' '),
  );
  protected readonly large = largeTextOfApp();

  public constructor() {
    addIcons({ archiveOutline, chevronForwardOutline });
  }
}
