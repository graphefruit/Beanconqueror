import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';

/** A text that may hold a rating, "best ★ 4,5 at 24": the star in the colour of stars. */
@Component({
  selector: 'app-star-text',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .star {
      color: var(--bq-brass);
    }
  `,
  template: `<!-- prettier-ignore -->
    @for (piece of pieces(); track $index) {@if ($index > 0) {<span class="star">★</span>}{{ piece }}}`,
})
export class StarTextComponent {
  public readonly text = input.required<string>();

  protected readonly pieces = computed(() => this.text().split('★'));
}
