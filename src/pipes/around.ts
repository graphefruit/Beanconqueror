import { Pipe, PipeTransform } from '@angular/core';

/**
 * Stands in for a value in a translation, so the text around it can be shown
 * and the value styled on its own, e.g. a device name with an ellipsis.
 */
export const SLOT = '\u0000';

/** The text before and after the first SLOT; all of it before when there is none. */
@Pipe({ name: 'around' })
export class AroundPipe implements PipeTransform {
  public transform(text: string): readonly [string, string] {
    const at = text.indexOf(SLOT);
    return at < 0 ? [text, ''] : [text.slice(0, at), text.slice(at + 1)];
  }
}
