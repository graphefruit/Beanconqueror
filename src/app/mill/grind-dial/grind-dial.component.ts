import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  model,
  signal,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';

import { Gesture, GestureController } from '@ionic/angular';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { map } from 'rxjs';

import { spokenLanguage } from '../../../directive/range-name.directive';
import { IGrindScale } from '../../../interfaces/mill/iMill';
import { HapticService } from '../../../services/hapticService/haptic.service';
import {
  formatGrind,
  grindAt,
  grindIndex,
  grindSteps,
  hearGrind,
  parseGrind,
} from '../../../stores/mills/grind-scale';

/** How far a finger moves the scale for one step. */
export const DIAL_STEP_PX = 12;
/** Page up and down move this many steps. */
const PAGE_STEPS = 10;

let nextId = 0;

/**
 * The grind size card: "Finer" / value / "Coarser" and below a
 * scale to swipe, 12 px per step, one haptic tick per step and no momentum.
 * A screen reader and the keyboard use a hidden native slider (arrow keys one
 * step, page up and down ten). Free text, and an old value that does not fit
 * the scale, take a text field of the same height.
 */
@Component({
  selector: 'app-grind-dial',
  host: { class: 'bq-card' },
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  styleUrl: './grind-dial.component.scss',
  template: `
    <div class="head">
      <span class="title" [id]="titleId">{{
        'MILL_GRIND_DIAL_TITLE' | translate
      }}</span>
      @if (label()) {
        <span class="meta">{{ label() }}</span>
      }
    </div>
    @if (textMode()) {
      <input
        type="text"
        class="text"
        [value]="value()"
        [attr.aria-labelledby]="titleId"
        (change)="typed($event)"
      />
    } @else {
      <div class="row">
        <button
          type="button"
          class="step"
          [attr.aria-label]="'MILL_GRIND_FINER' | translate"
          (click)="step(-1)"
        >
          −
        </button>
        <span class="value" aria-hidden="true">{{ shown() }}</span>
        <button
          type="button"
          class="step"
          [attr.aria-label]="'MILL_GRIND_COARSER' | translate"
          (click)="step(1)"
        >
          +
        </button>
      </div>
      <div
        #strip
        class="strip"
        aria-hidden="true"
        [style.background-position-x.px]="offset()"
      ></div>
      <input
        type="range"
        class="visually-hidden"
        min="0"
        step="1"
        [max]="steps()"
        [value]="index() ?? 0"
        [attr.aria-label]="'MILL_GRIND_DIAL_SCALE' | translate"
        [attr.aria-valuetext]="heard()"
        (change)="slid($event)"
        (keydown)="paged($event)"
      />
    }
  `,
})
export class GrindDialComponent {
  private readonly translate = inject(TranslateService);
  private readonly haptics = inject(HapticService);
  private readonly gestures = inject(GestureController);

  public readonly scale = input.required<IGrindScale>();
  /**
   * The grind size as stored, text; set once per released swipe or confirmed
   * step (R9).
   */
  public readonly value = model('');
  /** Grinder and burrs, e.g. "DF64 · SSP MP". */
  public readonly label = input('');

  protected readonly titleId = `grind-dial-${nextId++}`;
  private readonly strip = viewChild<ElementRef<HTMLElement>>('strip');
  /** The step under the finger while the scale is swiped. */
  private readonly dragged = signal<number | undefined>(undefined);

  private readonly language = toSignal(
    this.translate.onLangChange.pipe(map((change) => change.lang)),
    { initialValue: this.translate.getCurrentLang() ?? 'en' },
  );

  protected readonly steps = computed(() => grindSteps(this.scale()));
  private readonly parsed = computed(() =>
    parseGrind(this.value(), this.scale()),
  );
  protected readonly textMode = computed(
    () =>
      this.steps() === 0 ||
      (this.value().trim() !== '' && this.parsed() === undefined),
  );
  protected readonly index = computed(() => {
    const parsed = this.parsed();
    return (
      this.dragged() ??
      (parsed === undefined ? undefined : grindIndex(parsed, this.scale()))
    );
  });
  protected readonly shown = computed(() => {
    const index = this.index();
    return index === undefined
      ? '–'
      : formatGrind(
          grindAt(index, this.scale()),
          this.scale(),
          this.language(),
        );
  });
  protected readonly heard = computed(() => {
    const index = this.index();
    if (index === undefined) {
      return '';
    }
    this.language();
    const text = hearGrind(
      grindAt(index, this.scale()),
      this.scale(),
      spokenLanguage(),
    );
    return this.translate.instant(text.key, text.params) as string;
  });
  protected readonly offset = computed(
    () => -(this.index() ?? 0) * DIAL_STEP_PX,
  );

  public constructor() {
    let gesture: Gesture | undefined;
    afterNextRender(() => {
      const strip = this.strip()?.nativeElement;
      if (!strip) {
        return;
      }
      let from = 0;
      gesture = this.gestures.create({
        el: strip,
        gestureName: 'grind-dial',
        direction: 'x',
        threshold: 0,
        onStart: () => {
          from = this.index() ?? 0;
        },
        onMove: (detail) =>
          this.dragTo(from - Math.round(detail.deltaX / DIAL_STEP_PX)),
        onEnd: () => this.release(),
      });
      gesture.enable(true);
    });
    inject(DestroyRef).onDestroy(() => gesture?.destroy());
  }

  /** One step finer (-1) or coarser (+1), or `steps` at once. */
  public step(steps: number): void {
    this.commit((this.index() ?? 0) + steps);
  }

  protected slid(event: Event): void {
    this.commit(Number((event.target as HTMLInputElement).value));
  }

  protected paged(event: KeyboardEvent): void {
    const steps =
      event.key === 'PageUp'
        ? PAGE_STEPS
        : event.key === 'PageDown'
          ? -PAGE_STEPS
          : 0;
    if (steps !== 0) {
      event.preventDefault();
      this.step(steps);
    }
  }

  protected typed(event: Event): void {
    this.value.set((event.target as HTMLInputElement).value.trim());
  }

  /** Follows the finger; a tick for each step reached. */
  public dragTo(index: number): void {
    const next = this.clamped(index);
    if (next !== this.index()) {
      void this.haptics.tick();
      this.dragged.set(next);
    }
  }

  /** The finger is lifted: the step reached is the new value. */
  public release(): void {
    const reached = this.dragged();
    this.dragged.set(undefined);
    if (reached !== undefined) {
      this.commit(reached);
    }
  }

  private commit(index: number): void {
    const next = this.clamped(index);
    const parsed = this.parsed();
    if (
      parsed !== undefined &&
      grindIndex(parsed, this.scale()) === next &&
      this.value().trim() !== ''
    ) {
      return;
    }
    this.value.set(formatGrind(grindAt(next, this.scale()), this.scale()));
  }

  private clamped(index: number): number {
    return Math.min(this.steps(), Math.max(0, Math.round(index)));
  }
}
