import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  output,
  signal,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronForwardOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { fitLine } from '../../../../components/ui/brew-bar/fit-line';
import { appText } from '../../../../services/i18n/app-language';
import type { Told } from '../told';
import { fitTexts } from './fit-texts';
import type { EarlierGrind, EarlierGrinds } from './grind-view';

/** What the line does without as long as it does not fit: air, words, then one number after the other. */
const STEPS = ['close', 'short', 'two', 'one', 'none'] as const;

/**
 * What a bean was ground at before, beside the grind size that is set: "last › 14 · 16". A tap on
 * one takes it, a tap on the word leads to all of them with what each has brought. As many stand
 * there as find room, and none of them is cut.
 */
@Component({
  selector: 'app-earlier-grinds',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonIcon, TranslatePipe],
  host: { '[class.in-words]': 'inWords()' },
  template: `
    <button
      type="button"
      class="word"
      aria-haspopup="dialog"
      (click)="told.emit({ do: 'open', sheet: 'grindHistory' })"
    >
      <span class="text">
        <span [class.whole]="!!word().short">{{ word().whole }}</span>
        @if (word().short; as short) {
          <span class="brief">{{ short }}</span>
        }
      </span>
      <ion-icon
        name="chevron-forward-outline"
        aria-hidden="true"
        [flipRtl]="true"
      />
      <span class="visually-hidden"
        >, {{ 'BREW_GRIND.SEE_ALL' | translate }}</span
      >
    </button>
    @for (grind of grinds().last; track $index) {
      <button
        type="button"
        class="earlier"
        [attr.aria-label]="'BREW_GRIND.TAKE' | translate: { grind: grind.said }"
        (click)="take(grind)"
      >
        <bdi class="text" [class.bq-figure]="!inWords()">{{ grind.text }}</bdi>
      </button>
    }
  `,
  styleUrl: './earlier-grinds.component.scss',
})
export class EarlierGrindsComponent {
  public readonly grinds = input.required<EarlierGrinds>();
  /** Below a grind size that is a sentence: a line of words, which can break. */
  public readonly inWords = input(false, { transform: booleanAttribute });
  public readonly told = output<Told>();

  private readonly text = appText();
  /** What leads to all of them. */
  protected readonly word = computed<{ whole: string; short?: string }>(() =>
    this.grinds().isOfOtherBean
      ? {
          whole: this.text('BREW_GRIND.OF_OTHER_BEAN'),
          short: this.text('BREW_GRIND.OF_OTHER_BEAN_SHORT'),
        }
      : { whole: this.text('BREW_GRIND.LAST') },
  );

  public constructor() {
    addIcons({ chevronForwardOutline });
    const host = inject<ElementRef<HTMLElement>>(ElementRef);
    fitTexts(
      signal(host),
      () => this.word(),
      () => fitLine(host.nativeElement, host.nativeElement, STEPS),
    );
  }

  protected take({ stored }: EarlierGrind): void {
    this.told.emit({
      do: 'take',
      field: 'grind_size',
      from: 'last',
      text: stored,
    });
  }
}
