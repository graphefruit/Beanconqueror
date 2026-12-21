import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
  viewChild,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { expandOutline } from 'ionicons/icons';

import type { BrewFlow } from '../../../../classes/brew/brewFlow';
import { ChartAnnotation } from '../brew-chart-port';
import { BrewGraphViewComponent } from '../brew-graph-view/brew-graph-view.component';

/**
 * A stored graph over the width of its place as the button that shows it
 * in the large graph, its sign at the top end. Its name says what opens
 * ("Enlarge graph: …"); the lines are named there, so the drawing is not
 * read. Draws nothing until `flow` is read.
 */
@Component({
  selector: 'app-graph-button',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BrewGraphViewComponent, IonIcon],
  styleUrl: './graph-button.component.scss',
  template: `
    <button
      type="button"
      class="graph"
      [attr.aria-label]="label()"
      (click)="pressed.emit()"
    >
      @if (flow() !== undefined) {
        <app-brew-graph-view
          [flow]="flow() ?? null"
          [reference]="reference()"
          [marks]="marks()"
        />
      }
      <span class="enlarge" aria-hidden="true"
        ><ion-icon name="expand-outline"
      /></span>
    </button>
  `,
})
export class GraphButtonComponent {
  /** Undefined while it is read, null when there is none. */
  public readonly flow = input<BrewFlow | null | undefined>(undefined);
  public readonly reference = input<BrewFlow | null>(null);
  public readonly marks = input<readonly ChartAnnotation[]>([]);
  /** "Enlarge graph: Kiambu AA, Today". */
  public readonly label = input.required<string>();
  public readonly pressed = output<void>();
  /** The drawing, for its image; undefined until the flow is read. */
  public readonly view = viewChild(BrewGraphViewComponent);

  public constructor() {
    addIcons({ expandOutline });
  }
}
