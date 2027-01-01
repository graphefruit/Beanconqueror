import {
  afterRenderEffect,
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  input,
  output,
  viewChild,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  checkmarkOutline,
  closeOutline,
  playOutline,
  starOutline,
  stopOutline,
} from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import {
  BrewBarAction,
  BrewBarButtons,
  BrewBarMark,
  SaveProgress,
} from '../../../interfaces/brew/brew-bar';
import { isMark, mainKeyOf, SideKey, sideKeysOf } from './brew-bar-keys';
import { fitLine } from './fit-line';

/** What the bar does without on a narrow screen or with large text, in this order. */
const STEPS = ['no-words', 'short-main'] as const;
/** A round bar keeps its words. With the last step its main button is below the others. */
const ROUND_STEPS = [
  'short-words',
  'close-words',
  'no-clock',
  'short-main',
  'no-sign',
  'wraps',
  'stacked',
] as const;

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
 *
 * With `round` it is the bar of the new brew form, and its buttons come from `barOf`. The
 * sign of a button stands over its word, which stays on a narrow screen, too. A mark that
 * is set shows its time there, and a tap on it is `corrected`. What cannot be pressed now
 * keeps its place and the focus. "Save" stays pressed as long as the brew is being stored,
 * and gives way to a tick then.
 */
@Component({
  selector: 'app-brew-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, IonIcon],
  styleUrls: ['./brew-bar.component.scss', './round-bar.scss'],
  host: { '[class.round]': 'round()' },
  template: `
    <div #room class="room"></div>
    <div
      #line
      class="line"
      role="region"
      [attr.aria-label]="'BREW_BAR.NAME' | translate"
      [attr.data-phase]="buttons().phase"
    >
      @for (key of sideKeys(); track key.place) {
        @let word = key.word | translate;
        @let said = key.name ? (key.name | translate) : null;
        <button
          type="button"
          class="side"
          [attr.data-action]="key.action"
          [attr.aria-label]="
            key.time
              ? ('BREW_BAR.MARK_SET'
                | translate: { mark: word, time: key.time })
              : said
          "
          [attr.aria-pressed]="key.action === 'ignore' ? ignored() : null"
          [attr.aria-haspopup]="key.time ? 'dialog' : null"
          [attr.aria-disabled]="key.isBlocked || null"
          (focus)="placeWithFocus = key.place"
          (blur)="placeWithFocus = undefined"
          (click)="pressSide(key)"
        >
          @if (key.time) {
            <span class="time bq-figure" aria-hidden="true">{{
              key.time
            }}</span>
          } @else {
            <ion-icon aria-hidden="true" [name]="key.icon" />
          }
          <span
            class="word"
            [class.long]="!!key.short"
            [attr.aria-hidden]="!!key.name || null"
            >{{ word }}</span
          >
          @if (key.short) {
            <span class="word short" [attr.aria-hidden]="!!key.name || null">{{
              key.short | translate
            }}</span>
          }
        </button>
      }
      <!-- One element for every action: a new one would lose the focus. -->
      @let shown = mainKey();
      <button
        #main
        type="button"
        class="main"
        [class.saves]="saving() === 'runs'"
        [class.saved]="saving() === 'done'"
        [attr.data-action]="shown.action"
        [attr.aria-label]="
          shown.name ? (shown.name | translate: shown.params) : null
        "
        [attr.aria-haspopup]="shown.action === 'import' ? 'dialog' : null"
        [attr.aria-disabled]="shown.isHeld || null"
        (click)="pressMain()"
      >
        @if (shown.icon) {
          <ion-icon aria-hidden="true" [name]="shown.icon" />
        }
        <span>
          <span [class.long]="!!shown.short">
            <span>{{ shown.word | translate: shown.params }}</span>
            @if (shown.machine) {
              <span class="said">, {{ shown.machine }}</span>
            }
          </span>
          @if (shown.short) {
            <span class="short">
              <span>{{ shown.short | translate }}</span>
              @if (shown.machine) {
                <span class="said">, {{ shown.machine }}</span>
              }
            </span>
          }
          @if (shown.secondsLeft !== undefined) {
            &ngsp;<span class="bq-figure">{{ shown.secondsLeft }}</span>
          }
          @if (shown.action === 'finish') {
            &ngsp;<span class="clock"
              ><span aria-hidden="true">{{ dot() }}</span
              ><span [class.bq-figure]="round()">{{ clock() }}</span></span
            >
          }
        </span>
        @if (saving() === 'done') {
          <ion-icon class="tick" name="checkmark-outline" aria-hidden="true" />
        }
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
  public readonly round = input(false, { transform: booleanAttribute });
  /** What has come of a tap on "Save", which can stand elsewhere: then nothing shows it here. */
  public readonly progress = input<SaveProgress>();
  public readonly pressed = output<BrewBarAction>();
  /** A mark that is set was tapped, to correct its time. */
  public readonly corrected = output<BrewBarMark>();

  protected readonly sideKeys = computed(() =>
    sideKeysOf(this.buttons(), this.round()),
  );
  protected readonly mainKey = computed(() =>
    mainKeyOf(this.buttons(), this.round()),
  );
  protected readonly saving = computed(() =>
    this.mainKey().action === 'save' ? this.progress() : undefined,
  );
  protected placeWithFocus: string | undefined;
  /** Between "Done" and its time, never read out. */
  protected readonly dot = computed(() => (this.round() ? '· ' : '\u00a0· '));

  private readonly room = viewChild.required<ElementRef<HTMLElement>>('room');
  private readonly line = viewChild.required<ElementRef<HTMLElement>>('line');
  private readonly main =
    viewChild.required<ElementRef<HTMLButtonElement>>('main');
  /**
   * All that the line has to hold. Digits are as wide as each other, so of a time that
   * runs only the length counts.
   */
  private readonly content = computed(() =>
    JSON.stringify([
      this.sideKeys().map(({ word, time }) => [word, time?.length]),
      this.mainKey(),
      this.clock().length,
    ]),
  );

  public constructor() {
    addIcons({
      checkmarkOutline,
      closeOutline,
      playOutline,
      starOutline,
      stopOutline,
    });
    afterRenderEffect(() => {
      this.content();
      this.fitLine();
    });
    // Width and text size change what fits; both change the size of this element, but
    // nothing that the bar does then. So does a font that comes later.
    afterRenderEffect((onCleanup) => {
      let live = true;
      const resize = new ResizeObserver(() => this.fitLine());
      resize.observe(this.room().nativeElement);
      void document.fonts?.ready.then(() => live && this.fitLine());
      onCleanup(() => {
        live = false;
        resize.disconnect();
      });
    });
    // Runs before the buttons are drawn anew: one that goes would take the focus along.
    effect(() => {
      const isGoing = !this.sideKeys().some(
        (key) => key.place === this.placeWithFocus,
      );
      if (this.round() && this.placeWithFocus && isGoing) {
        this.main().nativeElement.focus();
      }
    });
  }

  protected pressSide(key: SideKey): void {
    if (key.isBlocked) {
      return;
    }
    if (key.time && isMark(key.action)) {
      this.corrected.emit(key.action);
      return;
    }
    this.pressed.emit(key.action);
    if (key.once) {
      this.main().nativeElement.focus();
    }
  }

  protected pressMain(): void {
    const { action, isHeld } = this.mainKey();
    if (!isHeld) {
      this.pressed.emit(action);
    }
  }

  private fitLine(): void {
    fitLine(
      this.line().nativeElement,
      this.main().nativeElement.querySelector('span'),
      this.round() ? ROUND_STEPS : STEPS,
    );
  }
}
