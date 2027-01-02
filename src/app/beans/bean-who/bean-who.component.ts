import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';

import { largeTextOfApp } from '../../../components/ui/cell-grid/large-text';
import { ThumbComponent } from '../../../components/ui/thumb/thumb.component';
import { IBean } from '../../../interfaces/bean/iBean';
import { appText } from '../../../services/i18n/app-language';
import { categoryPart } from '../../../stores/beans/bean-card-rules';
import { storedText } from '../../../stores/beans/bean-page-rules';
import { DeepReadonly } from '../../../stores/core/read-only';

/** Which coffee a sheet is about: its picture, and beside it the name over roaster and roast type. */
@Component({
  selector: 'app-bean-who',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ThumbComponent],
  template: `
    <!-- Large words need the width. -->
    @if (!large()) {
      <app-thumb
        size="row"
        icon="beanconqueror-nodo-coffee-bean"
        [photo]="photo()"
        [roast]="photo() ? 0 : degree()"
      />
    }
    <p>
      <span class="name">{{ bean().name }}</span>
      @if (line()) {
        <span class="line">{{ line() }}</span>
      }
    </p>
  `,
  styleUrl: './bean-who.component.scss',
})
export class BeanWhoComponent {
  public readonly bean =
    input.required<
      Partial<
        Pick<DeepReadonly<IBean>, 'name' | 'roaster' | 'bean_roasting_type'>
      >
    >();
  public readonly photo = input<string>();
  /** The roast degree, in whose colour it is drawn without a photo; 0 for none. */
  public readonly degree = input(0);

  private readonly t = appText();
  protected readonly large = largeTextOfApp();
  protected readonly line = computed(() => {
    const type = categoryPart(this.bean());
    return [
      storedText(this.bean().roaster).trim(),
      type ? this.t(type.key) : '',
    ]
      .filter((part) => part !== '')
      .join(' · ');
  });
}
