import { inject, Service } from '@angular/core';

import { TranslateLoader } from '@ngx-translate/core';
import { Observable, shareReplay } from 'rxjs';

import { Translations } from '../../../stores/settings/settings-search';

/**
 * The texts the settings search runs over, loaded once per language for the
 * app's lifetime: the search opens anew with every query typed into an empty
 * field, and its index is kept per loaded text object.
 */
@Service()
export class SearchDictionaries {
  private readonly loader = inject(TranslateLoader);
  private readonly loaded = new Map<string, Observable<Translations>>();

  public of(lang: string): Observable<Translations> {
    let texts = this.loaded.get(lang);
    if (texts === undefined) {
      texts = (
        this.loader.getTranslation(lang) as Observable<Translations>
      ).pipe(shareReplay(1));
      this.loaded.set(lang, texts);
    }
    return texts;
  }
}
