import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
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

import { SheetHeadComponent } from '../../../components/ui/sheet-head/sheet-head.component';
import { closeSheet } from '../../../components/ui/sheet/open-sheet';
import { ChipButtonDirective } from '../../../directive/chip-button.directive';
import { SearchbarNameDirective } from '../../../directive/searchbar-name.directive';
import { IFlavor } from '../../../interfaces/flavor/iFlavor';
import {
  pickedFlavors,
  searchedFlavors,
  ShownFlavor,
  translatedFlavors,
} from '../../../stores/cupping/cupping-rules';
import { FLAVOR_WHEEL } from '../cupping-texts';

/** How many aromas below an aroma of the wheel are ticked. */
function tickedBelow(
  flavor: ShownFlavor,
  ticked: Readonly<Record<string, boolean>>,
): number {
  return flavor.children.reduce(
    (sum, child) =>
      sum + (ticked[child.value] ? 1 : 0) + tickedBelow(child, ticked),
    0,
  );
}

function allBelow(flavor: ShownFlavor): number {
  return flavor.children.reduce((sum, child) => sum + 1 + allBelow(child), 0);
}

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
    SheetHeadComponent,
    SearchbarNameDirective,
    ChipButtonDirective,
  ],
  templateUrl: './cupping-flavor-sheet.component.html',
  styleUrl: './cupping-flavor-sheet.component.scss',
})
export class CuppingFlavorSheetComponent {
  private readonly translate = inject(TranslateService);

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
  /** Groups opened by hand; a search opens all that hold a hit. */
  protected readonly open = signal<ReadonlySet<number>>(new Set());

  private readonly wheel = translatedFlavors(
    FLAVOR_WHEEL,
    (key) => this.translate.instant(key) as string,
  );
  protected readonly shown = computed(() =>
    searchedFlavors(this.wheel, this.search()),
  );
  protected readonly searching = computed(() => this.search().trim() !== '');

  constructor() {
    addIcons({ addOutline, checkmarkOutline, chevronDownOutline, close });
    // However the sheet goes (×, swipe, Escape, back), an own aroma still
    // typed in its field is taken, as a typed value is on the page.
    inject(DestroyRef).onDestroy(() => this.addOwn());
  }

  protected isOpen(flavor: ShownFlavor): boolean {
    return this.searching() || this.open().has(flavor.value);
  }

  protected countOf(flavor: ShownFlavor): { ticked: number; all: number } {
    return {
      ticked: tickedBelow(flavor, this.ticked()),
      all: allBelow(flavor),
    };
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

  protected addOwn(): void {
    const text = this.typed().trim();
    if (text) {
      this.custom.update((custom) => [...custom, text]);
      this.typed.set('');
      this.changed();
    }
  }

  protected removeOwn(index: number): void {
    this.custom.update((custom) => custom.filter((_, i) => i !== index));
    this.changed();
  }

  protected close(from: EventTarget | null): void {
    void closeSheet(from);
  }

  private changed(): void {
    this.flavorChange()(pickedFlavors(this.ticked(), this.custom(), ''));
  }
}
