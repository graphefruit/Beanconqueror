import {
  ChangeDetectionStrategy,
  Component,
  inject,
  output,
} from '@angular/core';

import { LiveViewComponent } from '../live/live-view.component';
import { BrewFormChart } from './brew-form-chart';
import { BrewFormLive } from './brew-form-live';
import { BREW_SESSION } from './brew-form-session';
import { LiveLayer } from './live-layer';
import type { Told } from './told';

/**
 * The live view in its place over the form, with all that it is given. It loads with that view,
 * once the form is quiet.
 */
@Component({
  selector: 'app-form-live',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LiveViewComponent],
  template: `
    <app-live-view
      [session]="session"
      [title]="chart.title()"
      [parts]="view.parts()"
      [layout]="view.layout()"
      [method]="view.method()"
      [target]="chart.target()"
      [dose]="chart.dose()"
      [result]="view.result()"
      [names]="view.names()"
      [warnings]="view.warnings()"
      [buffer]="chart.buffer"
      [reference]="chart.reference()"
      [marks]="chart.marks()"
      [(switched)]="chart.switched"
      [(curves)]="chart.curves"
      [camera]="view.camera()?.isOn() === true"
      [open]="layer.isOpen()"
      [rests]="layer.rests()"
      (room)="view.room.set($event)"
      (closed)="layer.close()"
      (told)="told.emit($event)"
    />
  `,
  styles: `
    :host {
      display: contents;
    }

    /* Over the title, which Ionic lays at 10, and the paper. The bar below them is that of
       both. */
    app-live-view {
      grid-area: 1 / 1 / 3 / 2;
      z-index: 11;
    }

    /* On a phone that lies on its side it has its chart over the whole height. */
    @media (orientation: landscape) and (max-height: 500px) {
      app-live-view.both {
        grid-row-end: 4;
      }
    }
  `,
})
export class FormLiveComponent {
  protected readonly session = inject(BREW_SESSION);
  protected readonly chart = inject(BrewFormChart);
  protected readonly view = inject(BrewFormLive);
  protected readonly layer = inject(LiveLayer);
  public readonly told = output<Told>();
}
