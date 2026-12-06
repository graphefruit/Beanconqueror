import { Pipe, PipeTransform } from '@angular/core';

import { Bean } from '../../classes/bean/bean';
import { BEAN_FUNCTION_PIPE_ENUM } from '../../enums/beans/beanFunctionPipe';

@Pipe({ name: 'beanFunctionPipe' })
export class BeanFunction implements PipeTransform {
  public transform(value: Bean, action: BEAN_FUNCTION_PIPE_ENUM): any {
    try {
      if (!(value instanceof Bean)) {
        return undefined;
      }
      switch (action) {
        case BEAN_FUNCTION_PIPE_ENUM.IS_FROZEN:
          return value.isFrozen();
        case BEAN_FUNCTION_PIPE_ENUM.HAS_PHOTOS:
          return value.hasPhotos();
        case BEAN_FUNCTION_PIPE_ENUM.BEAN_AGE_IN_DAYS:
          return value.beanAgeInDays();
        case BEAN_FUNCTION_PIPE_ENUM.IS_UNFROZEN:
          return value.isUnfrozen();
      }
    } catch (ex) {}
  }
}
