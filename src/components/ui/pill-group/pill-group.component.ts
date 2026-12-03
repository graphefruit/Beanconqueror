import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';

import { TranslatePipe } from '@ngx-translate/core';

/** One choice of a pill group; `label` is a translation key. */
export interface PillOption<T> {
  value: T;
  label: string;
}

/**
 * A choice of two or three values as a row of pills (B3). Each pill is a
 * button with aria-pressed: ion-segment announces itself as tabs, which these
 * values are not.
 */
@Component({
  selector: 'app-pill-group',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  template: `
    <div class="pills" role="group" [attr.aria-label]="label() | translate">
      @for (option of options(); track option.value) {
        <button
          type="button"
          [attr.aria-pressed]="option.value === value()"
          (click)="choose(option.value)"
        >
          {{ option.label | translate }}
        </button>
      }
    </div>
  `,
  styles: `
    :host {
      display: block;
    }

    .pills {
      display: grid;
      grid-auto-flow: column;
      grid-auto-columns: minmax(0, 1fr);
      gap: 2px;
      padding: 2px;
      border-radius: var(--bq-radius-field);
      background: var(--bq-segment-track);
    }

    button {
      position: relative;
      min-height: 32px;
      padding: var(--bq-space-1) var(--bq-space-2);
      border: 0;
      border-radius: calc(var(--bq-radius-field) - 2px);
      background: none;
      color: var(--bq-text-primary);
      font: inherit;
      font-size: var(--bq-type-caption);
      line-height: var(--bq-leading-caption);
      overflow-wrap: anywhere;
      cursor: pointer;
    }

    /* Touch target 44 at a visible height of 32. */
    button::after {
      content: '';
      position: absolute;
      inset: -6px 0;
    }

    button[aria-pressed='true'] {
      background: var(--bq-segment-selected);
      font-weight: 600;
      box-shadow:
        inset 0 0 0 1px var(--bq-border-strong),
        var(--bq-shadow-segment);
    }

    button:focus-visible {
      outline: var(--bq-focus-ring-width) solid var(--bq-focus-ring);
      outline-offset: calc(-1 * var(--bq-focus-ring-width));
    }
  `,
})
export class PillGroupComponent<T> {
  /** Name of the group, a translation key, e.g. the setting it changes. */
  public readonly label = input.required<string>();
  public readonly options = input.required<readonly PillOption<T>[]>();
  public readonly value = input.required<T>();
  public readonly valueChange = output<T>();

  protected choose(value: T): void {
    if (value !== this.value()) {
      this.valueChange.emit(value);
    }
  }
}
