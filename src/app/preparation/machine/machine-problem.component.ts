import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  input,
  output,
  viewChild,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { warningOutline } from 'ionicons/icons';

/**
 * What went wrong while connecting a machine, in a card that a screen reader
 * reads at once (role alert): a heading, a sentence or a list of things to
 * check, and a button, with a quiet one beside it where a second way may help. The heading takes the focus when it shows.
 */
@Component({
  selector: 'app-machine-problem',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonIcon],
  host: { role: 'alert' },
  styleUrl: './machine-problem.component.scss',
  template: `
    <ion-icon name="warning-outline" aria-hidden="true" />
    <div class="body">
      <h3 #heading tabindex="-1">{{ title() }}</h3>
      @if (text()) {
        <p>{{ text() }}</p>
      }
      @if (items().length > 0) {
        <ul>
          @for (item of items(); track item) {
            <li>{{ item }}</li>
          }
        </ul>
      }
      @if (action()) {
        <div class="actions">
          <button type="button" class="m-outline" (click)="act.emit()">
            {{ action() }}
          </button>
          @if (second()) {
            <button type="button" class="m-text" (click)="actSecond.emit()">
              {{ second() }}
            </button>
          }
        </div>
      }
    </div>
  `,
})
export class MachineProblemComponent {
  public readonly title = input.required<string>();
  public readonly text = input('');
  public readonly items = input<readonly string[]>([]);
  public readonly action = input('');
  public readonly act = output();
  public readonly second = input('');
  public readonly actSecond = output();

  private readonly heading =
    viewChild.required<ElementRef<HTMLElement>>('heading');

  public constructor() {
    addIcons({ warningOutline });
    afterNextRender(() => {
      const heading = this.heading().nativeElement;
      // On the page behind an open sheet it would take the focus from its field.
      const sheet = document.activeElement?.closest('ion-modal');
      if (!sheet || sheet.contains(heading)) {
        heading.focus();
      }
    });
  }
}
