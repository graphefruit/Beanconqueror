import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  output,
  viewChild,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { closeOutline, starOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import {
  BrewBarAction,
  BrewBarButtons,
  BrewBarMain,
  BrewBarSide,
} from '../../../interfaces/brew/brew-bar';

interface SideButton {
  readonly icon: string;
  /** The visible word, a translation key. */
  readonly word: string;
  /** The name, a translation key; it contains the word (voice control). */
  readonly name: string;
  /** It goes away with its tap, as its time is taken or the brew goes on. */
  readonly once?: true;
}

const SIDE: Readonly<Record<BrewBarSide, SideButton>> = {
  tare: {
    icon: 'beanconqueror-scale-tare',
    word: 'BREW_BAR.TARE',
    name: 'BREW_BAR.TARE_NAME',
  },
  ignore: {
    icon: 'beanconqueror-scale-pause',
    word: 'A11Y.IGNORE_SCALE_WEIGHT',
    name: 'A11Y.IGNORE_SCALE_WEIGHT',
  },
  bloom: {
    icon: 'beanconqueror-blooming',
    word: 'A11Y.SET_BLOOM_TIME',
    name: 'A11Y.SET_BLOOM_TIME',
    once: true,
  },
  drip: {
    icon: 'beanconqueror-water-drop',
    word: 'A11Y.SET_FIRST_DRIP_TIME',
    name: 'A11Y.SET_FIRST_DRIP_TIME',
    once: true,
  },
  reset: {
    icon: 'beanconqueror-full-reset',
    word: 'BREW_BAR.RESET',
    name: 'A11Y.RESET_TIMER',
    once: true,
  },
  resume: {
    icon: 'beanconqueror-play',
    word: 'BREW_BAR.RESUME',
    name: 'A11Y.RESUME_TIMER',
    once: true,
  },
  rate: {
    icon: 'star-outline',
    word: 'BREW_DATA_RATING',
    name: 'BREW_DATA_RATING',
  },
  timer: {
    icon: 'beanconqueror-play',
    word: 'A11Y.START_TIMER',
    name: 'A11Y.START_TIMER',
    once: true,
  },
  waitForScale: {
    icon: 'beanconqueror-listening-start',
    word: 'A11Y.START_LISTENING_TO_SCALE',
    name: 'A11Y.START_LISTENING_TO_SCALE',
    once: true,
  },
  stopWaiting: {
    icon: 'close-outline',
    word: 'BREW_BAR.STOP_WAITING',
    name: 'BREW_BAR.STOP_WAITING',
    once: true,
  },
};

interface MainButton {
  readonly icon?: string;
  /** The visible word, a translation key. */
  readonly word: string;
  /** The word where the line is too narrow for the other; the name contains it. */
  readonly short?: string;
  /** The name where it is not the word, a translation key. */
  readonly name?: string;
  readonly params?: Readonly<Record<string, unknown>>;
}

const MAIN: Readonly<Record<BrewBarMain, MainButton>> = {
  start: {
    icon: 'beanconqueror-play',
    word: 'BREW_BAR.START',
    name: 'A11Y.START_TIMER',
  },
  waitForMachine: {
    word: 'BREW_BAR.WAIT_FOR_MACHINE',
    short: 'BREW_BAR.WAIT_SHORT',
    name: 'BREW_BAR.WAIT_FOR_MACHINE_SPOKEN',
  },
  waitForScale: {
    icon: 'beanconqueror-listening-start',
    word: 'A11Y.START_LISTENING_TO_SCALE',
  },
  startNow: {
    word: 'BREW_BAR.START_NOW',
    short: 'BREW_BAR.START',
    name: 'BREW_BAR.START_NOW',
  },
  stopWaiting: {
    word: 'BREW_BAR.STOP_WAITING',
    short: 'BREW_BAR.STOP_WAITING_SHORT',
    name: 'BREW_BAR.STOP_WAITING',
  },
  finish: { word: 'BREW_BAR.FINISH' },
  import: { word: 'SHOT_IMPORT.TITLE' },
  save: { word: 'SAVE' },
};

/**
 * The bar "Brewing" at the foot of a brew and of the live view: always one line, the
 * buttons 48 high, the main button last and filling the rest. The buttons
 * beside it carry their word while it fits and their symbol with the full
 * name otherwise (320 pt, large text); then the clock of "Done" goes too, and
 * a long word of the main button gives way to its short one.
 * Which buttons it shows comes from `brewBarButtons`.
 *
 * Most buttons beside it go away with their tap, so the focus moves on to the
 * main button instead of the page start.
 */
@Component({
  selector: 'app-brew-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, IonIcon],
  styleUrl: './brew-bar.component.scss',
  template: `
    <div
      #line
      class="line"
      role="region"
      [attr.aria-label]="'BREW_BAR.NAME' | translate"
      [attr.data-phase]="buttons().phase"
    >
      @for (side of buttons().side; track side) {
        @let button = SIDE[side];
        <button
          type="button"
          class="side"
          [attr.data-action]="side"
          [attr.aria-label]="button.name | translate"
          [attr.aria-pressed]="side === 'ignore' ? ignored() : null"
          (click)="pressSide(side)"
        >
          <ion-icon aria-hidden="true" [name]="button.icon" />
          <span class="word" aria-hidden="true">{{
            button.word | translate
          }}</span>
        </button>
      }
      <!-- One element for every action: a new one would lose the focus. -->
      @let action = buttons().main;
      @let shown = mainButton();
      <button
        #main
        type="button"
        class="main"
        [attr.data-action]="action"
        [attr.aria-label]="
          shown.name ? (shown.name | translate: shown.params) : null
        "
        [attr.aria-haspopup]="action === 'import' ? 'dialog' : null"
        (click)="pressed.emit(action)"
      >
        @if (shown.icon) {
          <ion-icon aria-hidden="true" [name]="shown.icon" />
        }
        <span>
          <span [class.long]="!!shown.short">{{
            shown.word | translate: shown.params
          }}</span>
          @if (shown.short) {
            <span class="short">{{ shown.short | translate }}</span>
          }
          @if (action === 'finish') {
            &ngsp;<span class="clock"
              ><span aria-hidden="true">&nbsp;·&#32;</span>{{ clock() }}</span
            >
          }
        </span>
      </button>
    </div>
  `,
})
export class BrewBarComponent {
  public readonly buttons = input.required<BrewBarButtons>();
  /** The time of the running brew, e.g. "0:24". */
  public readonly clock = input('0:00');
  /** The weight of the scale is ignored ("Ignore scale weight" pressed). */
  public readonly ignored = input(false);
  public readonly pressed = output<BrewBarAction>();

  protected readonly SIDE = SIDE;
  protected readonly mainButton = computed<MainButton>(() => {
    const { main, mainLabel } = this.buttons();
    const button = MAIN[main];
    return {
      ...button,
      word: mainLabel?.key ?? button.word,
      name: mainLabel?.spokenKey ?? button.name,
      params: mainLabel?.params,
    };
  });

  private readonly line = viewChild.required<ElementRef<HTMLElement>>('line');
  private readonly main =
    viewChild.required<ElementRef<HTMLButtonElement>>('main');
  /** Tabular digits keep the same width; only a longer string can overflow. */
  private readonly clockLength = computed(() => this.clock().length);

  public constructor() {
    addIcons({ closeOutline, starOutline });
    // Width and text size change what fits; both change the size of the line.
    afterRenderEffect((onCleanup) => {
      const resize = new ResizeObserver(() => this.fitLine());
      resize.observe(this.line().nativeElement);
      onCleanup(() => resize.disconnect());
    });
    afterRenderEffect(() => {
      this.buttons();
      this.clockLength();
      this.fitLine();
    });
  }

  protected pressSide(side: BrewBarSide): void {
    this.pressed.emit(side);
    if (SIDE[side].once) {
      this.main().nativeElement.focus();
    }
  }

  /**
   * Shows everything, then leaves out the words beside the main button and
   * then shortens that one while the line overflows. Straight on the element:
   * measuring needs the line drawn each way, which a render per step would
   * only delay.
   */
  private fitLine(): void {
    const line = this.line().nativeElement;
    line.classList.remove('no-words', 'short-main');
    if (this.overflows(line)) {
      line.classList.add('no-words');
      if (this.overflows(line)) {
        line.classList.add('short-main');
      }
    }
  }

  /** Whether a button or the text of the main button is cut off. */
  private overflows(line: HTMLElement): boolean {
    const text = this.main().nativeElement.querySelector('span');
    return (
      line.scrollWidth > line.clientWidth + 1 ||
      text.scrollWidth > text.clientWidth + 1
    );
  }
}
