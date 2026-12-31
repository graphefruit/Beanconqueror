import { NgTemplateOutlet } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

import { IonChip, IonContent, IonIcon, IonSearchbar } from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  addOutline,
  checkmarkOutline,
  chevronDownOutline,
  close,
} from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { SheetEdgeComponent } from '../../../components/ui/sheet-edge/sheet-edge.component';
import { SheetHeadComponent } from '../../../components/ui/sheet-head/sheet-head.component';
import { closeSheet } from '../../../components/ui/sheet/open-sheet';
import { ChipButtonDirective } from '../../../directive/chip-button.directive';
import { SearchbarNameDirective } from '../../../directive/searchbar-name.directive';
import { IFlavor } from '../../../interfaces/flavor/iFlavor';
import { SlashPartsPipe } from '../../../pipes/slash-parts';
import { WordsPipe } from '../../../pipes/words';
import { Announcer } from '../../../services/a11y/announcer.service';
import {
  flavorHits,
  pickedFlavors,
  ShownFlavor,
  translatedFlavors,
} from '../../../stores/cupping/cupping-rules';
import { cuppingBigNow, FLAVOR_WHEEL } from '../cupping-texts';

/**
 * Chooses the aromas of a cupping from the aroma wheel and own ones. A tick
 * counts at once for the page that opened it, which saves it once, so the
 * sheet has no "save" of its own and closing it in any way keeps the
 * choice. Each aroma has a stripe in its colour on the wheel, a group a
 * light tint of it, the names stay in the colour of the text.
 */
@Component({
  selector: 'app-cupping-flavor-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    NgTemplateOutlet,
    TranslatePipe,
    FormsModule,
    IonContent,
    IonIcon,
    IonSearchbar,
    IonChip,
    SheetEdgeComponent,
    SheetHeadComponent,
    SearchbarNameDirective,
    ChipButtonDirective,
    WordsPipe,
    SlashPartsPipe,
  ],
  // The shared rules of the redesigned screens: hyphens and word boxes.
  host: { class: 'bq-page' },
  templateUrl: './cupping-flavor-sheet.component.html',
  styleUrl: './cupping-flavor-sheet.component.scss',
})
export class CuppingFlavorSheetComponent {
  private readonly translate = inject(TranslateService);
  private readonly announcer = inject(Announcer);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  public readonly flavor = input.required<IFlavor>();
  /** Gets the aromas after every change. */
  public readonly flavorChange = input.required<(flavor: IFlavor) => void>();

  protected readonly ticked = linkedSignal(() => ({
    ...this.flavor().predefined_flavors,
  }));
  protected readonly custom = linkedSignal(() => [
    ...this.flavor().custom_flavors,
  ]);
  protected readonly typed = signal('');
  protected readonly search = signal('');
  /** Large text: only the ticked count beside the arrow, the name keeps its room. */
  protected readonly big = cuppingBigNow();
  /** Groups opened by hand. */
  protected readonly open = signal<ReadonlySet<number>>(new Set());
  /** The aromas removed since the sheet opened, to bring back at once. */
  private readonly removals = signal<
    readonly { readonly name: string; readonly undo: () => void }[]
  >([]);
  /** "Malz entfernt", or "3 aromas removed" for several. */
  protected readonly removed = computed(() => {
    const removals = this.removals();
    if (removals.length === 0) {
      return null;
    }
    return removals.length === 1
      ? (this.translate.instant('CUPPING.REMOVED', {
          name: removals[0].name,
        }) as string)
      : (this.translate.instant('CUPPING.REMOVED_SEVERAL', {
          count: removals.length,
        }) as string);
  });

  private readonly wheel = translatedFlavors(
    FLAVOR_WHEEL,
    (key) => this.translate.instant(key) as string,
  );
  protected readonly tree = this.wheel;
  protected readonly searching = computed(() => this.search().trim() !== '');
  /** Found aromas of every level, each with the groups above it. */
  protected readonly hits = computed(() =>
    flavorHits(this.wheel, this.search()),
  );
  /** Ticked and all aromas below each group. */
  protected readonly counts = computed(() => {
    const ticked = this.ticked();
    const counts = new Map<number, { ticked: number; all: number }>();
    const count = (flavor: ShownFlavor): { ticked: number; all: number } => {
      let result = { ticked: 0, all: 0 };
      for (const child of flavor.children) {
        const below = count(child);
        result = {
          ticked: result.ticked + below.ticked + (ticked[child.value] ? 1 : 0),
          all: result.all + below.all + 1,
        };
      }
      counts.set(flavor.value, result);
      return result;
    };
    this.wheel.forEach(count);
    return counts;
  });
  /** Ticked keys the wheel does not know, removable as own aromas. */
  protected readonly unknown = computed(() =>
    Object.entries(this.ticked())
      .filter(([key, on]) => on && !this.counts().has(Number(key)))
      .map(([key]) => ({
        key,
        name: (
          this.translate.instant('CUPPING.UNKNOWN_AROMA') as string
        ).replace('{{number}}', key),
      })),
  );

  constructor() {
    addIcons({ addOutline, checkmarkOutline, chevronDownOutline, close });
    // However the sheet goes (×, swipe, Escape, back), an own aroma still
    // typed in its field is taken, as a typed value is on the page.
    inject(DestroyRef).onDestroy(() => this.addOwn());
  }

  protected searchFor(text: string | null | undefined): void {
    this.search.set(text ?? '');
  }

  protected toggleOpen(flavor: ShownFlavor): void {
    this.open.update((open) => {
      const next = new Set(open);
      if (!next.delete(flavor.value)) {
        next.add(flavor.value);
      }
      return next;
    });
  }

  protected tick(flavor: ShownFlavor): void {
    this.ticked.update((ticked) => ({
      ...ticked,
      [flavor.value]: !ticked[flavor.value],
    }));
    this.changed();
  }

  protected addOwn(text = this.typed()): void {
    const own = text.trim();
    if (own) {
      this.custom.update((custom) => [...custom, own]);
      this.typed.set('');
      this.changed();
    }
  }

  /** A search without a hit can become an own aroma. */
  protected addSearched(): void {
    this.addOwn(this.search());
    this.search.set('');
  }

  protected removeOwn(index: number): void {
    const name = this.custom()[index];
    this.custom.update((custom) => custom.filter((_, i) => i !== index));
    this.afterRemove(name, index, () =>
      this.custom.update((custom) => [
        ...custom.slice(0, index),
        name,
        ...custom.slice(index),
      ]),
    );
  }

  protected removeUnknown(key: string, name: string, index: number): void {
    this.ticked.update((ticked) => ({ ...ticked, [key]: false }));
    this.afterRemove(name, this.custom().length + index, () =>
      this.ticked.update((ticked) => ({ ...ticked, [key]: true })),
    );
  }

  protected undoRemove(): void {
    [...this.removals()].reverse().forEach((removal) => removal.undo());
    this.removals.set([]);
    this.changed();
  }

  protected close(from: EventTarget | null): void {
    void closeSheet(from);
  }

  /** Says what went, offers it back and keeps the focus among the chips. */
  private afterRemove(name: string, index: number, undo: () => void): void {
    this.changed();
    this.removals.update((removals) => [...removals, { name, undo }]);
    this.announcer.announce(this.removed(), 'polite');
    afterNextRender(
      () => {
        const chips = [
          ...this.host.nativeElement.querySelectorAll<HTMLElement>(
            '.chips ion-chip',
          ),
        ];
        (chips[index] ?? chips.at(-1))?.focus();
      },
      { injector: this.injector },
    );
  }

  private changed(): void {
    this.flavorChange()(pickedFlavors(this.ticked(), this.custom(), ''));
  }
}
