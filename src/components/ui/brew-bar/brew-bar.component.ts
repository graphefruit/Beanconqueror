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
import { starOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

/** Where a brew stands for the bar. */
export type BrewBarPhase = 'before' | 'waiting' | 'running' | 'done';

/** A button beside the main button. */
export type BrewBarSide =
  'tare' | 'ignore' | 'bloom' | 'drip' | 'reset' | 'resume' | 'rate' | 'timer';

/** The main button, which fills the rest of the line. */
export type BrewBarMain =
  'start' | 'waitForScale' | 'startNow' | 'finish' | 'save' | 'import';

export type BrewBarAction = BrewBarSide | BrewBarMain;

export interface BrewBarButtons {
  readonly phase: BrewBarPhase;
  readonly side: readonly BrewBarSide[];
  readonly main: BrewBarMain;
}

/** The start of a machine that names what it starts ("Start P1"). */
export interface BrewBarStartLabel {
  readonly key: string;
  readonly spokenKey: string;
  readonly params: Readonly<Record<string, unknown>>;
}

interface SideButton {
  readonly icon: string;
  /** The visible word, a translation key. */
  readonly word: string;
  /** The name, a translation key; it contains the word (voice control). */
  readonly name: string;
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
  },
  drip: {
    icon: 'beanconqueror-water-drop',
    word: 'A11Y.SET_FIRST_DRIP_TIME',
    name: 'A11Y.SET_FIRST_DRIP_TIME',
  },
  reset: {
    icon: 'beanconqueror-full-reset',
    word: 'BREW_BAR.RESET',
    name: 'A11Y.RESET_TIMER',
  },
  resume: {
    icon: 'beanconqueror-play',
    word: 'BREW_BAR.RESUME',
    name: 'A11Y.RESUME_TIMER',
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
  },
};

/**
 * The bar "Brewing" at the foot of a brew and of the live view: always one line, the
 * buttons 48 high, the main button last and filling the rest. The buttons
 * beside it carry their word while it fits and their symbol with the full
 * name otherwise (320 pt, large text); then the clock of "Done" goes too.
 * Which buttons it shows comes from `brewBarButtons`.
 *
 * A button that took a time (bloom, first drip) goes away after the tap, so
 * the focus moves on to the main button instead of the page start.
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
          (click)="press(side)"
        >
          <ion-icon aria-hidden="true" [name]="button.icon" />
          <span class="word" aria-hidden="true">{{
            button.word | translate
          }}</span>
        </button>
      }
      @switch (buttons().main) {
        @case ('start') {
          @if (startLabel(); as start) {
            <button
              #main
              type="button"
              class="main"
              data-action="start"
              [attr.aria-label]="start.spokenKey | translate: start.params"
              (click)="press('start')"
            >
              <ion-icon aria-hidden="true" name="beanconqueror-play" />
              <span>{{ start.key | translate: start.params }}</span>
            </button>
          } @else {
            <button
              #main
              type="button"
              class="main"
              data-action="start"
              [attr.aria-label]="'A11Y.START_TIMER' | translate"
              (click)="press('start')"
            >
              <ion-icon aria-hidden="true" name="beanconqueror-play" />
              <span>{{ 'BREW_BAR.START' | translate }}</span>
            </button>
          }
        }
        @case ('waitForScale') {
          <button
            #main
            type="button"
            class="main"
            data-action="waitForScale"
            (click)="press('waitForScale')"
          >
            <ion-icon aria-hidden="true" name="beanconqueror-listening-start" />
            <span>{{ 'A11Y.START_LISTENING_TO_SCALE' | translate }}</span>
          </button>
        }
        @case ('startNow') {
          <button
            #main
            type="button"
            class="main"
            data-action="startNow"
            (click)="press('startNow')"
          >
            <span>{{ 'BREW_BAR.START_NOW' | translate }}</span>
          </button>
        }
        @case ('finish') {
          <button
            #main
            type="button"
            class="main"
            data-action="finish"
            (click)="press('finish')"
          >
            <span
              >{{ 'BREW_BAR.FINISH' | translate }}
              <span class="clock"
                ><span aria-hidden="true">&nbsp;·&#32;</span>{{ clock() }}</span
              >
            </span>
          </button>
        }
        @case ('import') {
          <button
            #main
            type="button"
            class="main"
            data-action="import"
            aria-haspopup="dialog"
            (click)="press('import')"
          >
            <span>{{ 'SHOT_IMPORT.TITLE' | translate }}</span>
          </button>
        }
        @case ('save') {
          <button
            #main
            type="button"
            class="main"
            data-action="save"
            (click)="press('save')"
          >
            <span>{{ 'SAVE' | translate }}</span>
          </button>
        }
      }
    </div>
  `,
})
export class BrewBarComponent {
  public readonly buttons = input.required<BrewBarButtons>();
  /** The time of the running brew, e.g. "0:24". */
  public readonly clock = input('0:00');
  /** The weight of the scale is ignored ("Ignore scale weight" pressed). */
  public readonly ignored = input(false);
  /** Names the start of a connected machine instead of "Start". */
  public readonly startLabel = input<BrewBarStartLabel | undefined>(undefined);
  public readonly pressed = output<BrewBarAction>();

  protected readonly SIDE = SIDE;

  private readonly line = viewChild.required<ElementRef<HTMLElement>>('line');
  private readonly main = viewChild<ElementRef<HTMLButtonElement>>('main');
  /** Tabular digits keep the same width; only a longer string can overflow. */
  private readonly clockLength = computed(() => this.clock().length);

  public constructor() {
    addIcons({ starOutline });
    // Width and text size change what fits; both change the size of the line.
    afterRenderEffect((onCleanup) => {
      const resize = new ResizeObserver(() => this.fitLine());
      resize.observe(this.line().nativeElement);
      onCleanup(() => resize.disconnect());
    });
    afterRenderEffect(() => {
      this.buttons();
      this.clockLength();
      this.startLabel();
      this.fitLine();
    });
  }

  protected press(action: BrewBarAction): void {
    this.pressed.emit(action);
    if (action === 'bloom' || action === 'drip') {
      this.main()?.nativeElement.focus();
    }
  }

  /**
   * Shows everything, then leaves out the words and then the clock while
   * the line overflows. Straight on the element: measuring needs the line
   * drawn each way, which a render per step would only delay.
   */
  private fitLine(): void {
    const line = this.line().nativeElement;
    line.classList.remove('no-words', 'no-clock');
    if (this.overflows(line)) {
      line.classList.add('no-words');
      if (this.overflows(line)) {
        line.classList.add('no-clock');
      }
    }
  }

  /** Whether a button or the text of the main button is cut off. */
  private overflows(line: HTMLElement): boolean {
    const text = this.main()?.nativeElement.querySelector('span');
    return (
      line.scrollWidth > line.clientWidth + 1 ||
      (!!text && text.scrollWidth > text.clientWidth + 1)
    );
  }
}
