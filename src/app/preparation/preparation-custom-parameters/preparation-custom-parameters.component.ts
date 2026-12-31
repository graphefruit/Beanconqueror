import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  forwardRef,
  inject,
  Injector,
  input,
  OnInit,
  signal,
  viewChild,
} from '@angular/core';

import {
  IonButton,
  IonContent,
  IonHeader,
  IonIcon,
  ModalController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { refreshOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { Preparation } from '../../../classes/preparation/preparation';
import { storedOrReported } from '../../../classes/storedOrReported';
import { HeaderComponent } from '../../../components/header/header.component';
import {
  BrewFieldsEditorComponent,
  FieldsTab,
} from '../../../components/parameter/brew-fields-editor/brew-fields-editor.component';
import {
  METHOD_FIELDS_DIALOG,
  MethodFieldsDialog,
} from '../../../components/parameter/custom-parameter-editor';
import { ButtonHintComponent } from '../../../components/ui/button-hint/button-hint.component';
import { IPreparation } from '../../../interfaces/preparation/iPreparation';
import { focusAfterRender } from '../../../services/a11y/focus-when-shown';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { UIAlert } from '../../../services/uiAlert';
import { UIToast } from '../../../services/uiToast';
import { StoredMethodFields } from '../../../stores/brews/brew-takeover-rules';
import { DeepReadonly } from '../../../stores/core/read-only';
import {
  CustomParametersPatch,
  PreparationCommands,
} from '../../../stores/preparations/preparation-commands';
import {
  OwnFields,
  ownFieldsOf,
  shownOwnFields,
} from '../../../stores/preparations/preparation-form-rules';
import { styleOf } from '../../../stores/preparations/preparation-type-rules';
import { toLegacyPreparation } from '../../../stores/preparations/preparation.store';
import { SettingsStore } from '../../../stores/settings/settings.store';

/**
 * The fields of a method. A method without fields of its own shows those of
 * the template; its first change stores them as its own, which "Undo" takes
 * back. "As the template again" follows the template once more and keeps the
 * own fields stored.
 */
@Component({
  selector: 'app-preparation-custom-parameters',
  templateUrl: './preparation-custom-parameters.component.html',
  host: { class: 'bq-page', '[class.bq-page--wide]': 'split()' },
  styles: `
    .back-to-template {
      margin-block: var(--bq-section-gap);
      margin-inline: var(--bq-gutter);
    }

    app-button-hint {
      margin-block-start: var(--bq-space-2);
      font-size: var(--bq-type-caption);
      line-height: var(--bq-leading-caption);
      color: var(--bq-text-secondary);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [
    {
      provide: METHOD_FIELDS_DIALOG,
      useExisting: forwardRef(() => PreparationCustomParametersComponent),
    },
  ],
  imports: [
    BrewFieldsEditorComponent,
    TranslatePipe,
    IonHeader,
    IonContent,
    IonButton,
    IonIcon,
    HeaderComponent,
    ButtonHintComponent,
  ],
})
export class PreparationCustomParametersComponent
  implements OnInit, MethodFieldsDialog
{
  private readonly modalController = inject(ModalController);
  private readonly preparationCommands = inject(PreparationCommands);
  private readonly uiAlert = inject(UIAlert);
  private readonly uiToast = inject(UIToast);
  private readonly settingsStore = inject(SettingsStore);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly backButton = viewChild('backButton', { read: ElementRef });
  protected readonly split = inject(TabletLayoutService).split;

  public static COMPONENT_ID = 'preparation-custom-parameters';
  public readonly preparation = input.required<DeepReadonly<IPreparation>>();
  /** A method being added: changed in place, stored by its form on "Save". */
  public readonly adding = input<Preparation>();
  /** The tab shown first, "Card" from the page of the views. */
  public readonly tab = input<FieldsTab>('form');
  /**
   * A copy of the dialog's own, which the list changes and stores field by
   * field; it needs the model for its labels.
   */
  public data: Preparation = new Preparation();
  /** The method follows the template, whose fields the list shows. */
  protected readonly following = signal(false);
  /** The name of the method; one being added may have none yet. */
  protected readonly title = computed(
    () => this.adding()?.name ?? this.preparation().name,
  );
  /** The name the sentence "As the template" gives, while it is so. */
  protected readonly follows = computed(() =>
    this.following() ? this.data.name : undefined,
  );
  /** Counts the changes made here beside the list. */
  protected readonly version = signal(0);
  /** The fields of the method while it follows the template, for "Undo". */
  private followed?: OwnFields;
  public readonly stored = computed((): StoredMethodFields => {
    this.version();
    // While it follows the template, `data` has the fields of that one.
    return {
      ...this.data,
      ...(this.following() ? this.followed : {}),
      style_type: styleOf(this.data),
    };
  });
  /** The first change took the template's fields as the method's own. */
  private adopted = false;

  constructor() {
    addIcons({ refreshOutline });
  }

  public ngOnInit(): void {
    this.data = this.adding() ?? toLegacyPreparation(this.preparation());
    if (!this.data.use_custom_parameters) {
      this.follow();
    }
  }

  /** Before a change is stored: the shown fields become the method's own. */
  public adopt(): () => void {
    if (!this.following()) {
      return () => undefined;
    }
    this.data.use_custom_parameters = true;
    this.following.set(false);
    this.adopted = true;
    return () => {
      this.data.use_custom_parameters = false;
      this.adopted = false;
      this.showTemplate();
    };
  }

  protected async changed(): Promise<void> {
    if (!this.adopted) {
      return;
    }
    this.adopted = false;
    const before = this.followed;
    if (
      before &&
      (await this.uiToast.showUndoToast(
        'FIELDS_OWN_CREATED',
        { name: this.data.name },
        { until: this.destroyRef },
      ))
    ) {
      Object.assign(this.data, before);
      await this.store(before);
      this.follow();
      this.focusTemplateSentence();
      this.uiToast.announceUndone();
    }
  }

  /** The method follows the template again; its own fields stay stored. */
  protected async backToTemplate(): Promise<void> {
    const own = ownFieldsOf(this.data);
    this.data.use_custom_parameters = false;
    if (!(await this.store({ use_custom_parameters: false }))) {
      this.data.use_custom_parameters = true;
      return;
    }
    this.follow();
    this.focusTemplateSentence();
    if (
      await this.uiToast.showUndoToast(
        'FIELDS_FOLLOWS_TEMPLATE_AGAIN',
        { name: this.data.name },
        { until: this.destroyRef },
      )
    ) {
      Object.assign(this.data, own);
      this.following.set(false);
      this.version.update((version) => version + 1);
      await this.store({ use_custom_parameters: true });
      this.uiToast.announceUndone();
      focusAfterRender(
        this.injector,
        () => this.backButton()?.nativeElement as HTMLElement | undefined,
      );
    }
  }

  public dismiss(): void {
    // A method being added keeps what it had when nothing was changed.
    if (this.following() && this.followed) {
      Object.assign(this.data, this.followed);
    }
    void this.modalController.dismiss(
      { dismissed: true },
      undefined,
      PreparationCustomParametersComponent.COMPONENT_ID,
    );
  }

  /** Shows the template's fields; the method keeps its own until a change. */
  private follow(): void {
    this.followed = ownFieldsOf(this.data);
    this.showTemplate();
  }

  private showTemplate(): void {
    Object.assign(
      this.data,
      shownOwnFields(this.data, this.settingsStore.settings()),
    );
    this.following.set(true);
    this.version.update((version) => version + 1);
  }

  /** The button is gone; the sentence "As the template" takes its place. */
  private focusTemplateSentence(): void {
    focusAfterRender(this.injector, () =>
      this.host.nativeElement.querySelector<HTMLElement>('.follows'),
    );
  }

  /** Stores what changed; nothing while the method is being added. */
  private store(patch: CustomParametersPatch): Promise<boolean> {
    if (this.adding()) {
      return Promise.resolve(true);
    }
    return storedOrReported(this.uiAlert, () =>
      this.preparationCommands.saveCustomParameters(
        this.data.config.uuid,
        patch,
      ),
    );
  }
}
