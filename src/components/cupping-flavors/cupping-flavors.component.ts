import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

import {
  IonCheckbox,
  IonChip,
  IonIcon,
  IonInput,
  IonItem,
  IonList,
  IonListHeader,
  IonSearchbar,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { addCircleOutline, close } from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import CuppingFlavors from '../../data/cupping-flavors/cupping-flavors.json';
import { ChipButtonDirective } from '../../directive/chip-button.directive';
import { IconButtonDirective } from '../../directive/icon-button.directive';
import { SearchbarNameDirective } from '../../directive/searchbar-name.directive';
import { IFlavor } from '../../interfaces/flavor/iFlavor';
import {
  pickedFlavors,
  searchedFlavors,
  translatedFlavors,
} from '../../stores/cupping/cupping-rules';

@Component({
  selector: 'cupping-flavors',
  templateUrl: './cupping-flavors.component.html',
  styleUrls: ['./cupping-flavors.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    TranslatePipe,
    IonList,
    IonListHeader,
    IonItem,
    IonInput,
    IonIcon,
    IconButtonDirective,
    IonChip,
    ChipButtonDirective,
    IonSearchbar,
    SearchbarNameDirective,
    IonCheckbox,
  ],
})
export class CuppingFlavorsComponent {
  private readonly translate = inject(TranslateService);

  public readonly flavor = input.required<IFlavor>();
  /** The aromas as they would be saved now, after every change. */
  public readonly flavorChange = output<IFlavor>();

  protected readonly selected = linkedSignal(() => ({
    ...this.flavor().predefined_flavors,
  }));
  protected readonly custom = linkedSignal(() => [
    ...this.flavor().custom_flavors,
  ]);
  protected readonly customFlavor = signal('');
  protected readonly search = signal('');

  private readonly allFlavors = translatedFlavors(
    CuppingFlavors,
    (key) => this.translate.instant(key) as string,
  );
  protected readonly shownFlavors = computed(() =>
    searchedFlavors(this.allFlavors, this.search()),
  );

  constructor() {
    addIcons({ addCircleOutline, close });
  }

  protected tick(value: number, ticked: boolean): void {
    this.selected.update((selected) => ({ ...selected, [value]: ticked }));
    this.changed();
  }

  protected typeCustomFlavor(text: string): void {
    this.customFlavor.set(text);
    this.changed();
  }

  protected addCustomFlavor(): void {
    const text = this.customFlavor();
    if (text) {
      this.custom.update((custom) => [...custom, text]);
      this.customFlavor.set('');
      this.changed();
    }
  }

  protected removeCustomFlavor(index: number): void {
    this.custom.update((custom) => custom.filter((_, i) => i !== index));
    this.changed();
  }

  private changed(): void {
    this.flavorChange.emit(
      pickedFlavors(this.selected(), this.custom(), this.customFlavor()),
    );
  }
}
