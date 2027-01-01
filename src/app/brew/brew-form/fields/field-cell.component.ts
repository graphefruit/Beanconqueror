import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';

import { TranslatePipe } from '@ngx-translate/core';

import { CellComponent } from '../../../../components/ui/cell/cell.component';
import type { Suggest } from '../../../../interfaces/suggestion/iSuggestion';
import { isField, leaveField } from '../../../../services/a11y/leave-field';
import { suggestionCountAnnouncer } from '../../../../services/a11y/suggestion-count';
import {
  BREW_FIELDS,
  type BrewFieldKey,
} from '../../../../stores/brews/brew-fields';
import {
  isTypedField,
  typedTime,
} from '../../../../stores/brews/field-text-rules';
import type { FieldView } from '../../../../stores/brews/field-view';
import { isGrindInWords } from '../../../../stores/brews/grind-step-rules';
import { NO_VALUE } from '../../../../stores/core/number-text';
import { scaleSign } from '../scale-sign';
import type { Told } from '../told';

/** What an empty field for words says of itself, as "–" would not say enough. */
const ASKS_FOR: Readonly<Partial<Record<BrewFieldKey, string>>> = {
  grind_size: 'BREW.PLACE_HOLDER.BREW_DATA_GRIND_SIZE',
  note: 'BREW.PLACE_HOLDER.BREW_DATA_NOTES',
  pressure_profile: 'BREW_PROFILE.PLACEHOLDER',
};

/** Whether a field holds words, also those that stand in the place of a number, "running". */
function isInWords({ key, text }: FieldView): boolean {
  switch (BREW_FIELDS[key].kind) {
    case 'text':
    case 'note':
      return true;
    case 'grind':
      return isGrindInWords(text);
    default:
      return /^\D+$/.test(text);
  }
}

/**
 * The box of a field that is typed in, or only read. It tells what was typed as it is left and
 * not with each key, and only where that is something else; from then on it shows how the brew
 * writes it, as "18,50" is the 18,5 that stood there before. Up to two keys find room at its
 * end: `<button bqEnd …>`.
 */
@Component({
  selector: 'app-field-cell',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CellComponent, TranslatePipe],
  templateUrl: './field-cell.component.html',
  // A note is as large as the values around it, and words stand in line with them.
  styles: `
    :host {
      display: contents;
      --bq-words-place: stretch;
      --bq-type-note: var(--bq-type-input);
      --bq-leading-note: var(--bq-leading-caption);
    }
  `,
})
export class FieldCellComponent {
  private readonly injector = inject(Injector);

  public readonly view = input.required<FieldView>();
  /** For words: what was typed there in earlier brews. */
  public readonly suggest = input<Suggest>();
  /** Alone in its row, see `app-cell`. */
  public readonly flat = input(false);
  public readonly told = output<Told>();

  protected readonly none = NO_VALUE;
  protected readonly announceCount = suggestionCountAnnouncer();
  /** What somebody types, until it was told and drawn; null at any other time. */
  private readonly typed = signal<string | null>(null);
  protected readonly text = computed(() => this.typed() ?? this.view().text);
  /** The colons of a time that is typed are those of the app. */
  private autoColon = false;

  private readonly inWords = computed(() => isInWords(this.view()));
  protected readonly kind = computed(() => {
    const { keyboard } = this.view();
    if (this.inWords()) {
      return 'text';
    }
    return keyboard === 'text' ? 'figure' : (keyboard ?? 'decimal');
  });
  protected readonly isNote = computed(
    () => BREW_FIELDS[this.view().key].kind === 'note',
  );
  /** A sentence of words that no phone knows. */
  protected readonly isInTerms = computed(
    () => this.view().key === 'pressure_profile',
  );
  /** It breaks into lines, as a grind size does that is a sentence. */
  protected readonly isLong = computed(
    () => this.isNote() || (this.inWords() && this.view().key === 'grind_size'),
  );
  protected readonly asksFor = computed(() =>
    this.inWords() ? ASKS_FOR[this.view().key] : undefined,
  );
  protected readonly fromScale = computed(() => scaleSign(this.view()) ?? '');
  protected readonly format = computed(() => {
    const { kind } = BREW_FIELDS[this.view().key];
    return kind === 'time' || kind === 'clock' ? this.asTime : null;
  });

  private readonly asTime = (typed: string): string => {
    const { text, autoColon } = typedTime(typed, this.autoColon);
    this.autoColon = autoColon;
    return text;
  };

  public constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    // Runs before the field gives way to a text: WebKit would tell nothing of it any more.
    effect(() => {
      if (this.view().state !== 'open') {
        untracked(() => leaveField(host));
      }
    });
  }

  protected type(text: string): void {
    this.typed.set(text);
  }

  protected leave(): void {
    const typed = this.typed();
    const { key: field, text } = this.view();
    this.autoColon = false;
    if (typed !== null && typed !== text && isTypedField(field)) {
      this.told.emit({ do: 'enter', field, text: typed });
    }
    // Only what was drawn can give way to a text that is the same as before.
    afterNextRender(
      () => this.typed.update((now) => (now === typed ? null : now)),
      { injector: this.injector },
    );
  }

  protected weigh(): void {
    const { key: field } = this.view();
    if (isTypedField(field)) {
      this.told.emit({ do: 'take', field, from: 'scale' });
    }
  }

  /** Enter ends all but a note, unless it has just taken a suggestion or ends a word of another script. */
  protected end(event: Event): void {
    const { target, defaultPrevented } = event;
    const isWriting = (event as KeyboardEvent).isComposing;
    if (isField(target) && !this.isNote() && !defaultPrevented && !isWriting) {
      target.blur();
    }
  }
}
