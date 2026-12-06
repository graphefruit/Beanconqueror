import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { personOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { HomeNavItem, HomeTab } from '../../app/home/home-nav';

/**
 * The tab bar's sections as a navigation rail at the start edge, for landscape
 * tablets: links in a named landmark, the section shown marked as the current
 * page. A link hands its section to the tabs instead of following its href, so
 * each section keeps its stack as it does from the tab bar.
 */
@Component({
  selector: 'app-nav-rail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonIcon, TranslatePipe],
  template: `
    <nav [attr.aria-label]="'A11Y.MAIN_NAVIGATION' | translate">
      @for (item of items(); track item.tab) {
        <a
          [attr.href]="item.href"
          [attr.aria-current]="item.tab === selected() ? 'page' : null"
          (click)="$event.preventDefault(); choose.emit(item.tab)"
        >
          <span class="nav-rail-icon">
            <ion-icon [name]="item.icon" aria-hidden="true" />
            @if (item.hint) {
              <span class="nav-rail-mark" aria-hidden="true"></span>
            }
          </span>
          @if (item.hint) {
            <span aria-hidden="true">{{ item.label | translate }}</span>
            <span class="visually-hidden">{{
              item.hint | translate: { tab: (item.label | translate) }
            }}</span>
          } @else {
            <span>{{ item.label | translate }}</span>
          }
        </a>
      }
    </nav>
  `,
  styles: `
    :host {
      display: block;
      box-sizing: border-box;
      width: var(--bq-nav-rail-width);
      height: 100%;
      overflow-y: auto;
      padding-block: calc(var(--bq-space-4) + env(safe-area-inset-top))
        calc(var(--bq-space-4) + env(safe-area-inset-bottom));
      padding-inline-start: env(safe-area-inset-left);
      background: var(--ion-tab-bar-background);
      border-inline-end: 1px solid var(--bq-border-subtle);
    }
    nav {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: var(--bq-space-1);
    }
    a {
      box-sizing: border-box;
      width: 64px;
      min-height: 56px;
      padding: var(--bq-space-1);
      border-radius: var(--bq-radius-field);
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: calc(var(--bq-space-1) / 2);
      color: var(--ion-tab-bar-color);
      font-size: var(--bq-type-tab-label);
      line-height: var(--bq-leading-caption);
      text-align: center;
      text-decoration: none;
      /* Long words and large text break onto more lines instead of being cut. */
      overflow-wrap: anywhere;
      hyphens: auto;
    }
    a[aria-current='page'] {
      background: var(--bq-surface-icon);
      color: var(--ion-tab-bar-color-selected);
      font-weight: 700;
    }
    a:focus-visible {
      outline: var(--bq-focus-ring-width) solid var(--bq-focus-ring);
      outline-offset: calc(-1 * var(--bq-focus-ring-width));
    }
    .nav-rail-icon {
      position: relative;
      display: flex;
    }
    ion-icon {
      color: inherit;
      font-size: 24px;
    }
    .nav-rail-mark {
      position: absolute;
      top: calc(var(--bq-space-1) / -2);
      inset-inline-end: calc(-1 * var(--bq-space-1));
      width: var(--bq-space-2);
      height: var(--bq-space-2);
      border-radius: var(--bq-radius-pill);
      background: var(--ion-color-danger);
    }
  `,
})
export class NavRailComponent {
  public readonly items = input.required<readonly HomeNavItem[]>();
  public readonly selected = input<string | undefined>();
  public readonly choose = output<HomeTab>();

  constructor() {
    addIcons({ personOutline });
  }
}
