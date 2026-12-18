import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  linkedSignal,
  resource,
  signal,
} from '@angular/core';

import {
  IonContent,
  IonFooter,
  IonInput,
  IonItem,
  IonList,
  IonRadio,
  IonRadioGroup,
  IonSearchbar,
  IonSpinner,
  ModalController,
  RadioGroupCustomEvent,
} from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { SearchbarNameDirective } from '../../directive/searchbar-name.directive';
import { AI_PROVIDER_ENUM } from '../../enums/settings/aiProvider';
import { fetchAvailableModels } from '../../services/aiBeanImport/cloud-model-list.service';
import { modelPlaceholder } from '../../stores/settings/settings-rules';
import {
  CHOSEN_ROLE,
  chosenByPointer,
  radioChosenByKey,
} from '../ui/choice-sheet/choice-sheet.component';
import { SaveLineComponent } from '../ui/save-line/save-line.component';
import { SheetHeadComponent } from '../ui/sheet-head/sheet-head.component';
import { closeSheet, openSheet } from '../ui/sheet/open-sheet';

/** What the sheet needs to list the models of a provider. */
export interface ModelSheetProps {
  readonly provider: AI_PROVIDER_ENUM;
  /** The provider as shown below the title. */
  readonly providerName: string;
  readonly apiKey: string;
  readonly baseUrl: string;
  /** The stored model; marked when the list has it. */
  readonly value: string;
}

/**
 * "Select model": the models the provider offers with the user's key, to
 * search and choose by name and id. While they load it says so; when they
 * cannot be loaded, the model name is typed and taken with "Apply". Closes
 * with the model id (role `choose`), or without one.
 */
@Component({
  selector: 'app-cloud-model-picker',
  templateUrl: './cloud-model-picker.component.html',
  styleUrl: './cloud-model-picker.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    SheetHeadComponent,
    SaveLineComponent,
    SearchbarNameDirective,
    IonContent,
    IonFooter,
    IonInput,
    IonItem,
    IonList,
    IonRadio,
    IonRadioGroup,
    IonSearchbar,
    IonSpinner,
  ],
})
export class CloudModelPickerComponent {
  public readonly provider = input.required<AI_PROVIDER_ENUM>();
  public readonly providerName = input('');
  public readonly apiKey = input.required<string>();
  public readonly baseUrl = input<string>();
  public readonly value = input('');

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly models = resource({
    params: () => ({
      provider: this.provider(),
      apiKey: this.apiKey(),
      baseUrl: this.baseUrl(),
    }),
    loader: ({ params }) =>
      fetchAvailableModels(params.provider, params.apiKey, params.baseUrl),
  });
  protected readonly searchTerm = signal('');
  /** Name and id; the id only once where the provider names a model by it. */
  protected readonly filteredModels = computed(() => {
    const term = this.searchTerm().toLowerCase();
    return (this.models.hasValue() ? this.models.value() : [])
      .filter(
        (m) =>
          m.id.toLowerCase().includes(term) ||
          m.name.toLowerCase().includes(term),
      )
      .map((m) => ({ ...m, idLine: m.name === m.id ? '' : m.id }));
  });
  /** The model name typed when the list cannot be loaded. */
  protected readonly typed = linkedSignal(() => this.value());
  protected readonly typedBlank = computed(() => !this.typed().trim());
  /** A model name of the provider, as an example in the empty field. */
  protected readonly example = computed(() =>
    modelPlaceholder(this.provider()),
  );

  /** Opens the sheet; resolves the chosen model id, or undefined. */
  public static async choose(
    modalController: ModalController,
    tablet: boolean,
    props: ModelSheetProps,
  ): Promise<string | undefined> {
    const { data, role } = await openSheet<string>(modalController, {
      component: CloudModelPickerComponent,
      props: { ...props },
      tablet,
      tall: true,
    });
    return role === CHOSEN_ROLE ? data : undefined;
  }

  protected choose(event: RadioGroupCustomEvent<string>): void {
    if (chosenByPointer(event)) {
      this.close(event.detail.value, CHOSEN_ROLE);
    }
  }

  protected chooseByKey(event: KeyboardEvent): void {
    const radio = radioChosenByKey(event);
    if (radio) {
      this.close(radio.value as string, CHOSEN_ROLE);
    }
  }

  protected apply(): void {
    const name = this.typed().trim();
    if (name) {
      this.close(name, CHOSEN_ROLE);
    }
  }

  protected close(modelId?: string, role = 'cancel'): void {
    void closeSheet(this.host.nativeElement, modelId, role);
  }
}
