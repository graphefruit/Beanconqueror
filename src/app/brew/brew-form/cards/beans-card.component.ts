import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';

import type { Told } from '../told';
import type { BeanOfBlend } from './bean-of-blend';

/** The beans of a brew that has several: each with its rest and what is weighed of it. */
@Component({
  selector: 'app-beans-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @for (bean of beans(); track $index) {
      <p>{{ bean.name }} {{ bean.rest?.text }} {{ bean.dose?.text || '–' }}</p>
    }
  `,
})
export class BeansCardComponent {
  public readonly beans = input.required<readonly BeanOfBlend[]>();
  public readonly told = output<Told>();
}
