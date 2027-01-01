import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  linkedSignal,
  resource,
  signal,
  viewChild,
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
  ModalController,
  RadioGroupCustomEvent,
} from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { SearchbarNameDirective } from '../../directive/searchbar-name.directive';
import { AI_PROVIDER_ENUM } from '../../enums/settings/aiProvider';
import { focusAfterRender } from '../../services/a11y/focus-when-shown';
import { fetchAvailableModels } from '../../services/aiBeanImport/cloud-model-list.service';
import { nameMatches } from '../../stores/core/name-match';
import { modelPlaceholder } from '../../stores/settings/settings-rules';
import { BusyMarkComponent } from '../ui/busy-mark/busy-mark.component';
import {
  CHOSEN_ROLE,
  chosenByPointer,
  openChosen,
  radioChosenByKey,
} from '../ui/choice-sheet/choice-sheet.component';
import { SaveLineComponent } from '../ui/save-line/save-line.component';
import { SheetEdgeComponent } from '../ui/sheet-edge/sheet-edge.component';
import { SheetHeadComponent } from '../ui/sheet-head/sheet-head.component';
import { openAtChosen } from '../ui/sheet/open-at-chosen';
import { closeSheet } from '../ui/sheet/open-sheet';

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
 * search and choose by name and id. While they load it says so. The name
 * can always be typed instead, from the row below the list, and is asked for
 * when the list cannot be loaded; "Apply" takes it. Closes with the model id
 * (role `choose`), or without one.
 */
@Component({
  selector: 'app-cloud-model-picker',
  templateUrl: './cloud-model-picker.component.html',
  styleUrl: './cloud-model-picker.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    SheetEdgeComponent,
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
    BusyMarkComponent,
  ],
})
export class CloudModelPickerComponent {
  public readonly provider = input.required<AI_PROVIDER_ENUM>();
  public readonly providerName = input('');
  public readonly apiKey = input.required<string>();
  public readonly baseUrl = input<string>();
  public readonly value = input('');
  /** Shown as a centred dialog, which keeps its own height. */
  public readonly tablet = input(false);

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  protected readonly models = resource({
    params: () => ({
      provider: this.provider(),
      apiKey: this.apiKey(),
      baseUrl: this.baseUrl(),
    }),
    loader: ({ params, abortSignal }) =>
      fetchAvailableModels(
        params.provider,
        params.apiKey,
        params.baseUrl,
        abortSignal,
      ),
  });
  protected readonly searchTerm = signal('');
  /** Name and id; the id only once where the provider names a model by it. */
  protected readonly filteredModels = computed(() => {
    const term = this.searchTerm();
    return (this.models.hasValue() ? this.models.value() : [])
      .filter((m) => nameMatches(m.id, term) || nameMatches(m.name, term))
      .map((m) => ({ ...m, idLine: m.name === m.id ? '' : m.id }));
  });
  /**
   * The name is typed: chosen below the list, which leaves out models it
   * cannot tell apart (e.g. of an own endpoint), or when it cannot be loaded.
   */
  private readonly typing = signal(false);
  protected readonly byHand = computed(
    () => this.typing() || !!this.models.error(),
  );
  protected readonly failed = computed(() => !!this.models.error());
  /** The list with its search: 90 % high, so typing a search never moves it. */
  private readonly listShown = computed(
    () => this.models.hasValue() && !this.byHand(),
  );
  /** The model name typed by hand. */
  protected readonly typed = linkedSignal(() => this.value());
  /** A model name of the provider, as an example in the empty field. */
  protected readonly example = computed(() =>
    modelPlaceholder(this.provider()),
  );

  /** Opens the sheet; resolves the chosen model id, or undefined. */
  public static choose(
    modalController: ModalController,
    tablet: boolean,
    props: ModelSheetProps,
  ): Promise<string | undefined> {
    return openChosen<string>(
      modalController,
      tablet,
      CloudModelPickerComponent,
      { ...props, tablet },
    );
  }

  private readonly content = viewChild(IonContent, {
    read: ElementRef<HTMLIonContentElement>,
  });

  public constructor() {
    // Its row is there once the models are loaded.
    openAtChosen(this.content, () =>
      this.models.hasValue() ? this.value() : undefined,
    );
    effect(() => {
      this.host.nativeElement
        .closest('ion-modal')
        ?.classList.toggle(
          'bq-sheet--tall',
          this.listShown() && !this.tablet(),
        );
    });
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

  /** Switches to typing the name, starting with what was searched. */
  protected typeByHand(): void {
    this.typed.set(this.searchTerm().trim() || this.value());
    this.typing.set(true);
    this.focusField();
  }

  /** Takes the typed name; without one the field takes the focus again. */
  protected apply(): void {
    const name = this.typed().trim();
    if (name) {
      this.close(name, CHOSEN_ROLE);
    } else {
      this.focusField();
    }
  }

  protected close(modelId?: string, role = 'cancel'): void {
    void closeSheet(this.host.nativeElement, modelId, role);
  }

  private focusField(): void {
    focusAfterRender(this.injector, () =>
      this.host.nativeElement.querySelector<HTMLElement>('ion-input input'),
    );
  }
}
