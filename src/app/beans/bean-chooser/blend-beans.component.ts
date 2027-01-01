import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  Injector,
  input,
  output,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { trashOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { ThumbComponent } from '../../../components/ui/thumb/thumb.component';
import { focusAfterRender } from '../../../services/a11y/focus-when-shown';
import type { BlendBean } from './blend';

/** The beans that are in a brew: one of several can be swapped for another one, or taken out. */
@Component({
  selector: 'app-blend-beans',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonIcon, ThumbComponent, TranslatePipe],
  template: `
    <h2 tabindex="-1">
      {{ 'BEAN_BLEND.IN_BREW' | translate }}
      @if (beans().length > 1) {
        <span class="count">{{ beans().length }}</span>
      }
    </h2>
    <ul>
      @for (bean of beans(); track $index) {
        <li>
          <app-thumb
            size="row"
            icon="beanconqueror-nodo-coffee-bean"
            [photo]="bean.photo"
            [roast]="bean.roast"
          />
          <span class="words">
            <span class="name">{{ bean.name }}</span>
            @for (fact of bean.facts; track $index) {
              &ngsp;<span class="fact">{{ fact }}</span>
            }
          </span>
          @if (beans().length > 1) {
            <span class="keys">
              <button
                type="button"
                class="bq-outline-pill bq-outline-pill-key"
                [attr.aria-label]="
                  'BEAN_BLEND.SWAP_SAID' | translate: { bean: bean.name }
                "
                (click)="swapped.emit($index)"
              >
                {{ 'BEAN_BLEND.SWAP' | translate }}
              </button>
              <button
                type="button"
                class="remove"
                [attr.aria-label]="
                  'A11Y.BREW_BEAN_PART_REMOVE' | translate: { bean: bean.name }
                "
                (click)="remove($index)"
              >
                <ion-icon name="trash-outline" aria-hidden="true" />
              </button>
            </span>
          }
        </li>
      }
    </ul>
    <h2 class="more">{{ 'BEAN_BLEND.ANOTHER' | translate }}</h2>
  `,
  styleUrl: './blend-beans.component.scss',
})
export class BlendBeansComponent {
  private readonly host =
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);

  public readonly beans = input.required<readonly BlendBean[]>();
  /** The places of the beans, from 0 on. */
  public readonly swapped = output<number>();
  public readonly removed = output<number>();

  public constructor() {
    addIcons({ trashOutline });
  }

  /** What was tapped has gone from its place then. */
  public focusHead(): void {
    focusAfterRender(this.injector, () => this.host.querySelector('h2'));
  }

  protected remove(at: number): void {
    this.removed.emit(at);
    this.focusHead();
  }
}
