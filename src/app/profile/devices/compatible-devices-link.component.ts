import { ChangeDetectionStrategy, Component, inject } from '@angular/core';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { openOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { WordsPipe } from '../../../pipes/words';
import { UIHelper } from '../../../services/uiHelper';

export const COMPATIBLE_DEVICES_URL =
  'https://beanconqueror.com/blog/compatible-devices/';

/**
 * Which devices work with the app: the website keeps the list current, the
 * texts of the app fell behind it. A link, as it leaves the app; it opens in
 * the browser of the system, not inside the app.
 */
@Component({
  selector: 'app-compatible-devices-link',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, WordsPipe, IonIcon],
  // The link is the text action of the blocks (.bq-textlink) in a row of its own. Its
  // symbol follows the last word, held to it by a word joiner (U+2060, hidden from
  // screen readers), also where the link wraps on a narrow screen.
  // It runs in the direction of its own language, as its words are boxes and a page from
  // right to left may show it in English.
  styles: `
    :host {
      display: block;
      padding: calc(var(--bq-space-1) * 2.5) var(--bq-gutter) 0;
    }

    a {
      display: flex;
      align-items: center;
    }

    /* A word goes to the next line whole. The address is wider than one at 320 and
       200 % text and breaks before its ending then. */
    .word {
      display: inline-block;
      max-width: 100%;
      overflow-wrap: anywhere;
    }

    .words {
      min-width: 0;
      font-size: var(--bq-type-group);
      line-height: var(--bq-leading-caption);
    }

    .words,
    .word {
      text-decoration: underline;
      text-underline-offset: 3px;
    }

    ion-icon {
      width: 1.2em;
      height: 1.2em;
      margin-inline-start: calc(var(--bq-space-1) * 1.5);
      color: inherit;
      vertical-align: -0.25em;
    }
  `,
  template: `
    <!-- prettier-ignore -->
    <a class="bq-textlink" dir="auto" [href]="url" (click)="open($event)"><span class="words">@for (word of 'DEVICES.COMPATIBLE_DEVICES' | translate | words; track $index) {@if (!$first) {{{ ' ' }}}<span class="word">@if (word === 'beanconqueror.com') {beanconqueror<wbr />.com} @else {{{ word }}}@if ($last) {<span aria-hidden="true">&#8288;</span><ion-icon name="open-outline" aria-hidden="true" />}</span>}</span></a>
  `,
})
export class CompatibleDevicesLinkComponent {
  private readonly uiHelper = inject(UIHelper);
  protected readonly url = COMPATIBLE_DEVICES_URL;

  public constructor() {
    addIcons({ openOutline });
  }

  protected open(event: Event): void {
    event.preventDefault();
    this.uiHelper.openExternalWebpage(this.url);
  }
}
