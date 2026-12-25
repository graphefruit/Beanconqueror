import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  input,
  output,
  viewChild,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';

import { fitLine } from '../../../ui/brew-bar/fit-line';
import { RestBarComponent } from '../../../ui/rest-bar/rest-bar.component';
import { SentenceComponent } from '../../../ui/sentence/sentence.component';
import { LineNameComponent } from '../readings/line-name.component';
import type { IgnoreKey, WayView } from './plate-view';

/** Of the sentence of a lost scale: the fewest words, and those smaller. */
const STEPS = ['brief', 'smaller'] as const;

/**
 * What stands below the weight of a brew: the bar that fills on the way to the target, the
 * name of the weight, a key that leaves its scale out for a while, and the target. While the
 * scale is gone its sentence lies over all that, which stays below it as it was: so nothing
 * moves, neither as the scale goes nor as it comes back.
 */
@Component({
  selector: 'app-target-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonIcon, LineNameComponent, RestBarComponent, SentenceComponent],
  templateUrl: './target-bar.component.html',
  styleUrl: './target-bar.component.scss',
})
export class TargetBarComponent {
  public readonly view = input.required<WayView>();
  public readonly pressed = output<IgnoreKey['action']>();

  private readonly bar = viewChild(RestBarComponent, {
    read: ElementRef<HTMLElement>,
  });
  private readonly lost = viewChild<ElementRef<HTMLElement>>('lost');

  constructor() {
    // Its sentences are as long as the language and the device make them, so whether they find
    // room is measured. The size of the text changes that of this place, too.
    afterRenderEffect((onCleanup) => {
      const lost = this.lost()?.nativeElement;
      this.view();
      if (!lost) {
        return;
      }
      const fit = () => fitLine(lost, lost, STEPS);
      fit();
      const resize = new ResizeObserver(fit);
      resize.observe(lost);
      onCleanup(() => resize.disconnect());
    });
  }

  /**
   * How much of the way is gone, 0 to 1. As the bar gets full it answers, once in a brew, also
   * where the weight wavers around its target. Of a scale that is gone nothing is known.
   */
  public fill(share: number): void {
    const bar = this.bar()?.nativeElement;
    if (!bar || this.view().lost) {
      return;
    }
    // A bar that has just come into the page has none, and is not seen to arrive.
    const before = bar.style.getPropertyValue('--bq-rest');
    const now = share.toFixed(4);
    if (now === before) {
      return;
    }
    bar.style.setProperty('--bq-rest', now);
    if (share === 1 && before) {
      bar.classList.add('arrives');
    } else if (share === 0) {
      bar.classList.remove('arrives');
    }
  }
}
