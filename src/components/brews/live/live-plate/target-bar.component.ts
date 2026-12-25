import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  output,
  viewChild,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';

import { RestBarComponent } from '../../../ui/rest-bar/rest-bar.component';
import { SentenceComponent } from '../../../ui/sentence/sentence.component';
import { LineNameComponent } from '../readings/line-name.component';
import type { IgnoreKey, WayView } from './plate-view';

/**
 * What stands below the weight of a brew: the bar that fills on the way to the target, the
 * name of the weight, a key that leaves its scale out for a while, and the target. Where the
 * scale is gone its sentence stands in the place of all that, as high.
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

  protected readonly hasBar = computed(() =>
    ['fills', 'runs'].includes(this.view().bar),
  );
  private readonly bar = viewChild(RestBarComponent, {
    read: ElementRef<HTMLElement>,
  });
  private share: number | undefined;

  /**
   * How much of the way is gone, 0 to 1. As the bar gets full it answers, once in a brew, also
   * where the weight wavers around its target.
   */
  public fill(share: number): void {
    const bar = this.bar()?.nativeElement;
    if (!bar || share === this.share) {
      return;
    }
    bar.style.setProperty('--bq-rest', share.toFixed(4));
    if (share === 1 && this.share < 1) {
      bar.classList.add('arrives');
    } else if (share === 0) {
      bar.classList.remove('arrives');
    }
    this.share = share;
  }
}
