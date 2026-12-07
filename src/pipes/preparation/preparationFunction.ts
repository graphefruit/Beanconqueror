import { Pipe, PipeTransform } from '@angular/core';

import { Preparation } from '../../classes/preparation/preparation';
import { PREPARATION_FUNCTION_PIPE_ENUM } from '../../enums/preparations/preparationFunctionPipe';

@Pipe({ name: 'preparationFunctionPipe' })
export class PreparationFunction implements PipeTransform {
  public transform(
    value: Preparation,
    action: PREPARATION_FUNCTION_PIPE_ENUM,
  ): any {
    try {
      switch (action) {
        case PREPARATION_FUNCTION_PIPE_ENUM.HAS_PHOTOS:
          return value.hasPhotos();
        case PREPARATION_FUNCTION_PIPE_ENUM.GET_ICON:
          return value.getIcon();
      }
    } catch (ex) {}
  }
}
