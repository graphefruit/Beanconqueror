import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  forwardRef,
  inject,
  Injector,
  input,
  model,
  OnInit,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';

import {
  IonButton,
  IonContent,
  IonHeader,
  IonIcon,
  IonModalToken,
  ModalController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { refreshOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { Preparation } from '../../../classes/preparation/preparation';
import { storedOrReported } from '../../../classes/storedOrReported';
import {
  BrewFieldsEditorComponent,
  FieldsTab,
} from '../../../components/parameter/brew-fields-editor/brew-fields-editor.component';
import {
  BrewParametersChange,
  METHOD_FIELDS_DIALOG,
  MethodFieldsDialog,
} from '../../../components/parameter/custom-parameter-editor';
import { FieldsBarComponent } from '../../../components/parameter/fields-bar/fields-bar.component';
import { FieldsPane } from '../../../components/parameter/fields-bar/fields-pane';
import { ButtonHintComponent } from '../../../components/ui/button-hint/button-hint.component';
import { IPreparation } from '../../../interfaces/preparation/iPreparation';
import { focusAfterRender } from '../../../services/a11y/focus-when-shown';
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
  sameOwnFields,
  shownOwnFields,
} from '../../../stores/preparations/preparation-form-rules';
import { styleOf } from '../../../stores/preparations/preparation-type-rules';
import { toLegacyPreparation } from '../../../stores/preparations/preparation.store';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { FieldsTemplatePage } from '../../fields/fields-template.page';

/** A copy to change; an old entry can lack a whole set, in which nothing is on then. */
function copyOf(preparation: DeepReadonly<IPreparation>): Preparation {
  const copy = toLegacyPreparation(preparation);
  for (const set of [
    'manage_parameters',
    'visible_list_view_parameters',
    'repeat_coffee_parameters',
  ] as const) {
    Object.assign(copy, { [set]: copy[set] ?? {} });
  }
  return copy;
}

/**
 * The fields of a method. A method without fields of its own shows those of
 * the template; its first change stores them as its own, which "Undo" takes
 * back. "As the template again" follows the template once more and keeps the
 * own fields stored.
 */
@Component({
  selector: 'app-preparation-custom-parameters',
  templateUrl: './preparation-custom-parameters.component.html',
  host: { class: 'bq-page' },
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
    FieldsBarComponent,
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
  private readonly editor = viewChild.required(BrewFieldsEditorComponent);
  private readonly backButton = viewChild('backButton', { read: ElementRef });

  public static COMPONENT_ID = 'preparation-custom-parameters';
  public readonly preparation = input.required<DeepReadonly<IPreparation>>();
  /** A method being added: changed in place, stored by its form on "Save". */
  public readonly adding = input<Preparation>();
  /** The tab shown, at first "Card" from the page of the views. */
  public readonly tab = model<FieldsTab>('form');
  /** In a column of the overview; not set in its dialog. */
  public readonly pane = input<FieldsPane>();
  /** The id for its name, which names the column. */
  public readonly paneTitle = input<string | null>(null);
  /** Back of what stands alone in the place of the overview. */
  public readonly closed = output<void>();
  /** Asks for the template in the same column, at the tab shown now. */
  public readonly templateAsked = output<FieldsTab>();
  /**
   * A copy of the dialog's own, which the list changes and stores field by
   * field; it needs the model for its labels.
   */
  public data: Preparation = new Preparation();
  /** The method follows the template, whose fields the list shows. */
  protected readonly following = signal(false);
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
  /** The writes from here that are not done yet. */
  private readonly writes = signal(0);
  /** What the copy was last made of. */
  private madeOf?: readonly unknown[];

  constructor() {
    addIcons({ refreshOutline });
    // On every way out: Android back and Escape close it without `dismiss`.
    inject(IonModalToken, { optional: true })?.addEventListener(
      'ionModalWillDismiss',
      () => this.leaveAsItWas(),
    );
    // The column outlives a visit to another page, where the method or the template can change
    // as well. A dialog covers everything else.
    effect(() => {
      const sources = [this.preparation(), this.settingsStore.settings()];
      if (
        this.pane() &&
        this.writes() === 0 &&
        sources.some((source, index) => source !== this.madeOf?.[index])
      ) {
        untracked(() => this.takeStored());
        this.madeOf = sources;
      }
    });
  }

  public ngOnInit(): void {
    this.madeOf = [this.preparation(), this.settingsStore.settings()];
    this.data = this.adding() ?? copyOf(this.preparation());
    if (!this.data.use_custom_parameters) {
      this.follow();
    }
  }

  public async during<T>(write: () => Promise<T>): Promise<T> {
    this.writes.update((count) => count + 1);
    try {
      return await write();
    } finally {
      this.writes.update((count) => count - 1);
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

  public async switchOffStored(): Promise<void> {
    const change: BrewParametersChange = {
      manage_parameters: { set_last_coffee_brew: false },
    };
    if (this.followed && (await this.store(change))) {
      Object.assign(this.followed.manage_parameters, change.manage_parameters);
      this.version.update((version) => version + 1);
    }
  }

  /**
   * The template over the fields of the method, at the same tab. Back from it, the method is
   * as it was left: same tab, same place, also one that is still being added. Beside the
   * overview the template takes its column instead.
   */
  protected async openTemplate(): Promise<void> {
    if (this.pane() === 'beside') {
      this.templateAsked.emit(this.tab());
      return;
    }
    const modal = await this.modalController.create({
      component: FieldsTemplatePage,
      componentProps: { tabInDialog: this.tab() },
    });
    await modal.present();
    await modal.onWillDismiss();
    if (this.following()) {
      this.showTemplate();
    }
    this.version.update((version) => version + 1);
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
        { name: this.editor().head().name },
        { until: this.destroyRef },
      ))
    ) {
      // Own fields that came from elsewhere since stay stored.
      const back =
        this.followed === before ? before : { use_custom_parameters: false };
      await this.during(async () => {
        Object.assign(this.data, back);
        await this.store(back);
        this.follow();
      });
      this.focusTemplateSentence();
      this.uiToast.announceUndone();
    }
  }

  /** The method follows the template again; its own fields stay stored. */
  protected async backToTemplate(): Promise<void> {
    const own = ownFieldsOf(this.data);
    this.data.use_custom_parameters = false;
    const stored = await this.during(async () => {
      if (await this.store({ use_custom_parameters: false })) {
        this.follow();
        return true;
      }
      this.data.use_custom_parameters = true;
      return false;
    });
    if (!stored) {
      return;
    }
    this.focusTemplateSentence();
    if (
      await this.uiToast.showUndoToast(
        'FIELDS_FOLLOWS_TEMPLATE_AGAIN',
        { name: this.editor().head().name },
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
    void this.modalController.dismiss(
      { dismissed: true },
      undefined,
      PreparationCustomParametersComponent.COMPONENT_ID,
    );
  }

  /** A method being added keeps what it had when nothing was changed. */
  private leaveAsItWas(): void {
    if (this.following() && this.followed) {
      Object.assign(this.data, this.followed);
    }
  }

  /**
   * Shows what is stored now in the same copy, which the tabs and an open sheet hold. "Undo" of
   * the first change does not bring back what was before fields that came from elsewhere.
   */
  private takeStored(): void {
    const stored = copyOf(this.preparation());
    if (!this.following() && !sameOwnFields(copyOf(this.data), stored)) {
      this.followed = undefined;
    }
    Object.assign(this.data, stored, { card_view: stored.card_view });
    if (this.data.use_custom_parameters) {
      this.following.set(false);
      this.version.update((version) => version + 1);
    } else {
      this.follow();
    }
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

  /** The button is gone; the note about following the template takes its place. */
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
