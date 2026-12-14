import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  input,
  viewChild,
} from '@angular/core';

/**
 * A sentence shown with a button that the button also says as its
 * description. Ionic moves an id reference of `aria-describedby` into the
 * shadow root of `ion-button`, where it finds nothing; so the button carries
 * the sentence as `aria-description`, and the visible one is hidden from
 * screen readers so that it is not read twice.
 *
 * The button is looked up below the parent of the sentence when it renders;
 * render both together (in the same block), so that the button is there
 * whenever the sentence is.
 */
@Component({
  selector: 'app-button-hint',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'aria-hidden': 'true' },
  styles: `
    :host {
      display: block;
    }
  `,
  template: `<span #said>{{ text() }}</span>`,
})
export class ButtonHintComponent {
  /** The id of the button the sentence belongs to. */
  public readonly button = input.required<string>();
  public readonly text = input.required<string>();
  private readonly said = viewChild.required<ElementRef<HTMLElement>>('said');

  constructor() {
    afterRenderEffect((onCleanup) => {
      const button =
        this.said().nativeElement.parentElement?.parentElement?.querySelector(
          `#${CSS.escape(this.button())}`,
        );
      button?.setAttribute('aria-description', this.text());
      onCleanup(() => button?.removeAttribute('aria-description'));
    });
  }
}
