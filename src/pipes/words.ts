import { Pipe, PipeTransform } from '@angular/core';

/**
 * The words of a text, to show each in a `bq-word` box: a word moves down
 * whole and is hyphenated only when it alone is wider than its line.
 */
@Pipe({ name: 'words' })
export class WordsPipe implements PipeTransform {
  public transform(text: string): readonly string[] {
    return text.split(' ').filter((word) => word !== '');
  }
}
