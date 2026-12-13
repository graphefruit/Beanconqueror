import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  signal,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronDownOutline, star } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { WordsPipe } from '../../../pipes/words';
import { CardView } from '../statistic-view';

/**
 * A chart of the statistics as text first (V5 T11): its title, a sentence
 * that says the whole and is its text alternative, the picture hidden from
 * screen readers, and "As a table" that opens every value in a real table.
 * Bars say their value in words; columns are one colour, with values on the
 * highest and the last only.
 */
@Component({
  selector: 'app-statistic-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, IonIcon, WordsPipe],
  templateUrl: './statistic-card.component.html',
  styleUrl: './statistic-card.component.scss',
})
export class StatisticCardComponent {
  public readonly view = input.required<CardView>();
  /** Level of the title: 2 under the page title, 3 beside the overview. */
  public readonly level = input(2);
  /** In the preview the table stays closed and cannot be opened. */
  public readonly preview = input(false);

  protected readonly open = signal(false);
  protected readonly headId = computed(
    () => `statistic-card-${this.view().id.replace('.', '-')}`,
  );
  protected readonly tableId = computed(() => `${this.headId()}-table`);
  protected readonly tableSay = computed(() => {
    const view = this.view();
    return view.tableMore ? `${view.title}, ${view.tableMore}` : view.title;
  });

  public constructor() {
    addIcons({ chevronDownOutline, star });
  }
}
