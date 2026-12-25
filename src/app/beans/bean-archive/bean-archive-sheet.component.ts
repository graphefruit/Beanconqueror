import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';

import {
  IonButton,
  IonContent,
  IonFooter,
  ModalController,
} from '@ionic/angular';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { appTextScale } from '../../../classes/angular/text-scale';
import { CellGridComponent } from '../../../components/ui/cell-grid/cell-grid.component';
import { CellComponent } from '../../../components/ui/cell/cell.component';
import { SheetEdgeComponent } from '../../../components/ui/sheet-edge/sheet-edge.component';
import {
  setSheetDismissible,
  SheetHeadComponent,
} from '../../../components/ui/sheet-head/sheet-head.component';
import {
  SheetKeysComponent,
  type SheetKey,
} from '../../../components/ui/sheet-keys/sheet-keys.component';
import { closeSheet, openSheet } from '../../../components/ui/sheet/open-sheet';
import { StarRatingComponent } from '../../../components/ui/star-rating/star-rating.component';
import { StepperComponent } from '../../../components/ui/stepper/stepper.component';
import {
  ArchiveAsks,
  ArchivedValues,
} from '../../../stores/beans/bean-archive-rules';
import { BeanRatingControl } from '../../../stores/beans/bean-sheet-rules';
import { NO_VALUE, numberText } from '../../../stores/core/number-text';
import { pluralKey } from '../../../stores/core/plural-key';
import { announceStep } from '../../settings/group/open-choice';

/** Which of several bags a sheet asks about, from 1. */
export interface BagPlace {
  readonly at: number;
  readonly of: number;
}

/** What the sheet shows and how it stores the answer. */
export interface BeanArchiveSheetProps {
  readonly name: string;
  /** The brews of the bean, which stay. */
  readonly brews: number;
  /** The rated brews a suggestion was taken from; 0 without one. */
  readonly rated: number;
  readonly asks: ArchiveAsks;
  /** The rating shown first: the stored one, else the suggestion. */
  readonly rating: BeanRatingControl;
  readonly note: string;
  /** The grams a brew left in the bag, when the sheet came up by itself. */
  readonly left?: number;
  /** All of the bag went into frozen portions. */
  readonly frozen?: boolean;
  /** In the look of the sheets in the form of a brew, where the bean is kept or archived. */
  readonly flat?: boolean;
  readonly place?: BagPlace;
  /**
   * Told the rating and the note as somebody has changed them, with each change: who wipes the
   * sheet away has given them all the same.
   */
  readonly given?: (values: Partial<ArchivedValues>) => void;
  readonly language: string;
  /** Stores the answer and resolves whether it was stored; reports a failure itself. */
  readonly save: (values: ArchivedValues) => Promise<boolean>;
}

/** The role the sheet closes with once the bean was archived. */
const ARCHIVED = 'archived';

/** The text size from which the answers end the content instead of standing fixed below it. */
const FLOWING_ANSWERS_SCALE = 1.75;

/**
 * "Archive “Kiambu AA”?", built like the delete sheet: what stays and where
 * the bean is found, then its rating and note to give a last verdict, with
 * "Archive" and "Cancel" fixed below. Archiving stores both in one write;
 * the sheet stays open when that fails, the store has said why.
 * With `flat` it looks as in the form of a brew, whose bags are asked about
 * one after the other: "Keep" and "Archive" side by side.
 */
@Component({
  selector: 'app-bean-archive-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page', '[class.flat]': 'flat()' },
  imports: [
    NgTemplateOutlet,
    TranslatePipe,
    IonButton,
    IonContent,
    IonFooter,
    SheetEdgeComponent,
    SheetHeadComponent,
    SheetKeysComponent,
    StarRatingComponent,
    StepperComponent,
    CellGridComponent,
    CellComponent,
  ],
  styleUrl: './bean-archive-sheet.component.scss',
  templateUrl: './bean-archive-sheet.component.html',
})
export class BeanArchiveSheetComponent {
  private readonly translate = inject(TranslateService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  public readonly name = input.required<string>();
  public readonly brews = input.required<number>();
  public readonly rated = input(0);
  public readonly asks = input.required<ArchiveAsks>();
  public readonly rating = input.required<BeanRatingControl>();
  public readonly note = input('');
  public readonly left = input<number | undefined>(undefined);
  public readonly frozen = input(false);
  public readonly flat = input(false);
  public readonly place = input<BagPlace>();
  public readonly given = input<BeanArchiveSheetProps['given']>();
  public readonly language = input('en');
  public readonly save =
    input.required<(values: ArchivedValues) => Promise<boolean>>();

  protected readonly leadId = 'bean-archive-lead';
  protected readonly hintId = 'bean-archive-hint';
  protected readonly announce = announceStep();
  protected readonly saving = signal(false);
  /** Once a rating was chosen the suggestion is no longer named. */
  private readonly touched = signal(false);
  protected readonly value = linkedSignal(() => this.rating().value);
  protected readonly noteText = linkedSignal(() => this.note());
  protected readonly notePlaceholder = computed(() =>
    this.flat() ? this.text('EMPTY_BAG.NOTES') : NO_VALUE,
  );

  private readonly textScale = appTextScale();
  protected readonly flowing = computed(
    () => !this.flat() && this.textScale() >= FLOWING_ANSWERS_SCALE,
  );
  protected readonly keys = computed<SheetKey<'keep' | 'archive'>[]>(() => [
    { press: 'keep', text: this.text('EMPTY_BAG.KEEP') },
    { press: 'archive', text: this.text('ARCHIVE'), isMain: true },
  ]);

  /** The chosen rating after the stars, "–" without one. */
  protected readonly ratingText = computed(() => {
    const value = this.value();
    return value > 0 ? numberText(value, this.language(), { max: 1 }) : '–';
  });

  /** "4 g left – the bag looks finished. Your 9 brews stay. You'll find …" */
  protected readonly lead = computed(() => {
    const brews = this.brews();
    const left = this.left();
    return [
      left === undefined
        ? ''
        : this.text('BEAN_ARCHIVE_SHEET_LEFT', {
            grams: numberText(left, this.language(), { max: 1 }),
          }),
      this.frozen() ? this.text('BEAN_ARCHIVE_SHEET_FROZEN') : '',
      brews === 0
        ? ''
        : this.text(
            pluralKey('BEAN_ARCHIVE_SHEET_KEEP', brews, this.language()),
            { count: brews },
          ),
      this.text('BEAN_ARCHIVE_SHEET_WHERE'),
    ]
      .filter(Boolean)
      .join(' ');
  });
  protected readonly suggested = computed(() => {
    const rated = this.rated();
    if (rated === 0 || this.touched()) {
      return '';
    }
    return this.text(
      pluralKey('BEAN_ARCHIVE_SHEET_SUGGESTED', rated, this.language()),
      { count: rated },
    );
  });

  /** Opens the sheet; resolves what was stored, undefined when it was closed. */
  public static async ask(
    modalController: ModalController,
    translate: TranslateService,
    tablet: boolean,
    props: BeanArchiveSheetProps,
  ): Promise<ArchivedValues | undefined> {
    const { name, flat, place } = props;
    const { data, role } = await openSheet<ArchivedValues>(modalController, {
      component: BeanArchiveSheetComponent,
      props: { ...props },
      tablet,
      flat,
      focus: 'title',
      // The title in the head is a heading, not the dialog's name.
      label: [
        translate.instant('BEAN_ARCHIVE_SHEET_TITLE', { name }) as string,
        ...(place
          ? [translate.instant('EMPTY_BAG.PLACE', place) as string]
          : []),
      ].join(', '),
    });
    return role === ARCHIVED ? data : undefined;
  }

  protected choose(value: number): void {
    this.touched.set(true);
    this.value.set(value);
    this.tellGiven();
  }

  protected write(note: string): void {
    this.noteText.set(note);
    this.tellGiven();
  }

  protected answer(key: 'keep' | 'archive'): Promise<void> {
    const from = this.host.nativeElement;
    return key === 'archive' ? this.archive(from) : this.close(from);
  }

  protected async archive(from: EventTarget | null): Promise<void> {
    if (this.saving()) {
      return;
    }
    const values: ArchivedValues = {
      rating: this.asks().rating ? this.value() : this.rating().value,
      note: this.asks().note ? this.noteText() : this.note(),
    };
    const modal = this.host.nativeElement.closest('ion-modal');
    this.saving.set(true);
    setSheetDismissible(modal, false);
    let saved: boolean;
    try {
      saved = await this.save()(values);
    } finally {
      this.saving.set(false);
      setSheetDismissible(modal, true);
    }
    if (saved) {
      await closeSheet(from, values, ARCHIVED);
    }
  }

  protected async close(from: EventTarget | null): Promise<void> {
    await closeSheet(from, undefined, 'cancel');
  }

  private tellGiven(): void {
    this.given()?.({
      ...(this.touched() && { rating: this.value() }),
      ...(this.noteText() !== this.note() && { note: this.noteText() }),
    });
  }

  private text(key: string, params?: object): string {
    return this.translate.instant(key, params) as string;
  }
}
