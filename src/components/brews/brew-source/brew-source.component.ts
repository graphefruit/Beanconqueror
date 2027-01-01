import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { TranslatePipe } from '@ngx-translate/core';

/**
 * "From xBloom" on a brew that another app handed over: quiet, without a box, as it is neither
 * a key nor a choice. It takes the size and the colour of the text it stands in. The sign is
 * drawn inline, as an ion-icon would not come out in a shared picture.
 */
@Component({
  selector: 'app-brew-source',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  styles: `
    :host {
      display: block;
      overflow-wrap: anywhere;
    }

    svg {
      flex: none;
      width: 1.15em;
      height: 1.15em;
      margin-inline-end: 0.25em;
      vertical-align: -0.16em;
      fill: none;
      stroke: var(--brew-source-sign, var(--bq-brass));
      stroke-linecap: round;
      stroke-linejoin: round;
      stroke-width: 32px;
    }
  `,
  template: `<svg viewBox="0 0 512 512" aria-hidden="true">
      <rect width="256" height="480" x="128" y="16" rx="48" />
      <path
        d="M176 16h24a8 8 0 0 1 8 8 16 16 0 0 0 16 16h64a16 16 0 0 0 16-16 8 8 0 0 1 8-8h24"
      /></svg
    >{{ 'TAKEOVER.SOURCE' | translate: { app: app() } }}`,
})
export class BrewSourceComponent {
  /** The name of the app, already as short as its place asks for (`shownForeignText`). */
  public readonly app = input.required<string>();
}
