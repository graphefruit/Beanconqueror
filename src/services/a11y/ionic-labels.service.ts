import { DestroyRef, DOCUMENT, inject, Service } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { TranslateService } from '@ngx-translate/core';

import { translateIonicLabels } from './ionic-labels';

/**
 * Translates Ionic's English labels in every modal, when it opens and when
 * the app language changes. The grip of a sheet is decoration and hidden
 * from screen readers: the sheet closes with its close button, so a button
 * "resize dialog" would only be one more stop.
 */
@Service()
export class IonicLabelsService {
  private readonly document = inject(DOCUMENT);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);

  public start(): void {
    this.document.addEventListener(
      'ionModalWillPresent',
      this.onModalWillPresent,
      true,
    );
    this.translate.onLangChange
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        for (const modal of this.document.querySelectorAll('ion-modal')) {
          this.labelModal(modal);
        }
      });
    this.destroyRef.onDestroy(() =>
      this.document.removeEventListener(
        'ionModalWillPresent',
        this.onModalWillPresent,
        true,
      ),
    );
  }

  private readonly onModalWillPresent = (event: Event): void => {
    if (event.target instanceof HTMLElement) {
      this.labelModal(event.target);
    }
  };

  private labelModal(modal: HTMLElement): void {
    const root = modal.shadowRoot;
    if (!root) {
      return;
    }
    const handle = root.querySelector<HTMLElement>('.modal-handle');
    handle?.setAttribute('aria-hidden', 'true');
    translateIonicLabels(root, this.translate);
  }
}
