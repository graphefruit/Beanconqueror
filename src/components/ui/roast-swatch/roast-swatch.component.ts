import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';

/** The colour of a degree of roast, 1 to 5, before its number; only to be seen. */
@Component({
  selector: 'app-roast-swatch',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'aria-hidden': 'true', '[style.background]': 'colour()' },
  styles: `
    :host {
      display: inline-block;
      width: 0.75rem;
      height: 0.75rem;
      margin-inline-end: calc(var(--bq-space-1) * 1.25);
      border-radius: calc(var(--bq-space-1) * 0.75);
      box-shadow: 0 0 0 1px var(--bq-card-line);
      vertical-align: -0.06em;
    }
  `,
  template: '',
})
export class RoastSwatchComponent {
  public readonly degree = input.required<number>();

  protected readonly colour = computed(
    () =>
      `var(--bq-roast-${Math.min(5, Math.max(1, Math.ceil(this.degree())))})`,
  );
}
