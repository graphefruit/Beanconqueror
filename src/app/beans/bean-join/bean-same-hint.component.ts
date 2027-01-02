import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronForwardOutline, closeOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { largeTextOfApp } from '../../../components/ui/cell-grid/large-text';
import { appLanguage, appText } from '../../../services/i18n/app-language';
import { countKey } from '../../../stores/core/count-key';

/** "3 beans more than once ›": a line above the list that leads to them, and can be put aside. */
@Component({
  selector: 'app-bean-same-hint',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonIcon, TranslatePipe],
  template: `
    <button
      type="button"
      class="open"
      aria-haspopup="dialog"
      (click)="opened.emit()"
    >
      @if (!large()) {
        <ion-icon
          class="sign"
          name="beanconqueror-nodo-layers"
          aria-hidden="true"
        />
      }
      <span>{{ text() }}</span>
      <ion-icon
        name="chevron-forward-outline"
        [flipRtl]="true"
        aria-hidden="true"
      />
    </button>
    <button
      type="button"
      class="close"
      [attr.aria-label]="'BEAN_PACK_SAME_HIDE_SCREEN_READER' | translate"
      (click)="putAside.emit()"
    >
      <ion-icon name="close-outline" aria-hidden="true" />
    </button>
  `,
  styles: `
    :host {
      display: flex;
      align-items: center;
      margin: 0 var(--bq-gutter) var(--bq-card-gap);
      border-radius: var(--bq-radius-card);
      background: var(--bq-surface-card);
      box-shadow:
        var(--bq-shadow-card),
        inset 0 0 0 1px var(--bq-card-edge);
    }

    button {
      display: flex;
      align-items: center;
      border: 0;
      background: none;
      color: var(--bq-text-primary);
      font: inherit;
      cursor: pointer;
    }

    .open {
      flex: 1;
      gap: var(--bq-space-3);
      min-width: 0;
      min-height: var(--bq-button-height);
      padding: var(--bq-space-3) 0 var(--bq-space-3) var(--bq-section-pad);
      border-radius: var(--bq-radius-card);
      font-weight: 600;
      line-height: 1.3;
      text-align: start;
    }

    span {
      flex: 1;
      min-width: 0;
      overflow-wrap: break-word;
    }

    .close {
      flex: none;
      justify-content: center;
      width: var(--bq-touch-target);
      height: var(--bq-touch-target);
      padding: 0;
      border-radius: 50%;
    }

    button:focus-visible {
      outline: var(--bq-focus-ring-width) solid var(--bq-focus-ring);
      outline-offset: calc(-1 * var(--bq-focus-ring-width));
    }

    ion-icon {
      flex: none;
      width: 20px;
      height: 20px;
      color: var(--bq-text-secondary);
    }

    .sign {
      color: var(--bq-brass);
    }
  `,
})
export class BeanSameHintComponent {
  /** How many coffees there are more than once. */
  public readonly count = input.required<number>();
  public readonly opened = output<void>();
  public readonly putAside = output<void>();

  private readonly t = appText();
  private readonly language = appLanguage();
  protected readonly large = largeTextOfApp();
  protected readonly text = computed(() => {
    const { key, params } = countKey(
      'BEAN_PACK_SAME',
      this.count(),
      this.language(),
    );
    return this.t(key, params);
  });

  public constructor() {
    addIcons({ chevronForwardOutline, closeOutline });
  }
}
