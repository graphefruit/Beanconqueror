import {
  booleanAttribute,
  Directive,
  effect,
  ElementRef,
  inject,
  input,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';

import { closeOutline, searchOutline } from 'ionicons/icons';

import { TranslateService } from '@ngx-translate/core';

import { largeTextOfApp } from '../components/ui/cell-grid/large-text';
import { translateIonicLabels } from '../services/a11y/ionic-labels';

type StencilElement = HTMLElement & {
  componentOnReady?: () => Promise<unknown>;
  placeholder?: string;
  searchIcon?: string;
  clearIcon?: string;
};

let ruler: CanvasRenderingContext2D | null | undefined;

/**
 * Whether `text` fits the text room of the search field `field`: its width
 * less the room its input keeps for the magnifier and the end.
 */
function fitsField(field: HTMLElement, text: string): boolean {
  const input = field.querySelector('input');
  if (!input) {
    return true;
  }
  const style = getComputedStyle(input);
  const room =
    field.getBoundingClientRect().width -
    parseFloat(style.paddingInlineStart) -
    parseFloat(style.paddingInlineEnd) -
    parseFloat(style.borderInlineStartWidth) -
    parseFloat(style.borderInlineEndWidth);
  ruler ??= document.createElement('canvas').getContext('2d');
  if (!ruler) {
    return true;
  }
  // The shorthand is empty where a part cannot be written in it.
  ruler.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
  return ruler.measureText(text).width <= room;
}

/**
 * Names the search field of an ion-searchbar after what it searches, and its
 * clear button in the app language. Ionic names them "search text" and
 * "reset" in English and passes no name from the host to the field. Its
 * signs are outlines as every sign of the app; Ionic's own ones are heavy.
 */
@Directive({ selector: 'ion-searchbar[searchName]' })
export class SearchbarNameDirective {
  private readonly host =
    inject<ElementRef<StencilElement>>(ElementRef).nativeElement;
  private readonly translate = inject(TranslateService);

  /** What the field searches, e.g. "Search beans". */
  public readonly searchName = input.required<string>();
  /**
   * Shows the name as the placeholder where it fits the field, else and at
   * large text the short "Search"; Ionic's own placeholder is English.
   */
  public readonly namePlaceholder = input(false, {
    transform: booleanAttribute,
  });

  private readonly fits = signal(true);
  private readonly large = largeTextOfApp();

  private readonly rendered = signal(false);
  private readonly language = toSignal(this.translate.onLangChange);

  constructor() {
    this.host.searchIcon = searchOutline;
    this.host.clearIcon = closeOutline;

    // ion-searchbar renders its field into the light DOM once it has loaded.
    const loaded = this.host.componentOnReady?.() ?? Promise.resolve();
    void loaded.then(() => this.rendered.set(true));

    effect(() => {
      const name = this.searchName();
      this.language();
      if (!this.rendered()) {
        return;
      }
      this.host
        .querySelector('input.searchbar-input')
        ?.setAttribute('aria-label', name);
      translateIonicLabels(this.host, this.translate);
    });

    // Measured like the field draws it: the width follows screen and text size.
    effect((onCleanup) => {
      const name = this.searchName();
      if (!this.namePlaceholder()) {
        return;
      }
      const measure = () => this.fits.set(fitsField(this.host, name));
      // Observed at once; measured again once Ionic has rendered its field.
      const observer = new ResizeObserver(measure);
      observer.observe(this.host);
      if (this.rendered()) {
        measure();
      }
      onCleanup(() => observer.disconnect());
    });

    effect(() => {
      this.language();
      if (this.namePlaceholder()) {
        this.host.placeholder =
          this.fits() && !this.large()
            ? this.searchName()
            : (this.translate.instant('LIST_HEAD_SEARCH_SHORT') as string);
      }
    });
  }
}
