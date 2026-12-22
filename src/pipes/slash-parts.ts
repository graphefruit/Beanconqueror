import { Pipe, PipeTransform } from '@angular/core';

/**
 * A word in its parts after each "/" ("Apfel/", "Birne"), to show with a
 * break opportunity between them: a name like "Apfel/Birne" wraps after the
 * slash instead of in the middle of a word. The text itself stays whole.
 */
@Pipe({ name: 'slashParts' })
export class SlashPartsPipe implements PipeTransform {
  public transform(word: string): readonly string[] {
    return word.split(/(?<=\/)/).filter((part) => part !== '');
  }
}
