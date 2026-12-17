import { Pipe, PipeTransform } from '@angular/core';

import { holdsValue } from '../../stores/beans/bean-form-layout-rules';

/**
 * Whether a field of a bean shows: while its switch `args[0]` is on, or
 * while the bean holds a value `args[1]` in it, so nothing stored is hidden.
 */
@Pipe({ name: 'beanFieldVisiblePipe' })
export class BeanFieldVisiblePipe implements PipeTransform {
  public transform(_settings: unknown, args: readonly unknown[]): boolean {
    return args[0] === true || holdsValue(args[1]);
  }
}
