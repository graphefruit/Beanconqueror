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

import { IonContent, IonTextarea, ModalController } from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { storedOrReported } from '../../../classes/storedOrReported';
import { SheetEdgeComponent } from '../../../components/ui/sheet-edge/sheet-edge.component';
import { SheetHeadComponent } from '../../../components/ui/sheet-head/sheet-head.component';
import {
  SheetKey,
  SheetKeysComponent,
} from '../../../components/ui/sheet-keys/sheet-keys.component';
import { openSheet } from '../../../components/ui/sheet/open-sheet';
import PREPARATION_TRACKING from '../../../data/tracking/preparationTracking';
import { OneLineDirective } from '../../../directive/one-line.directive';
import { IPreparationTool } from '../../../interfaces/preparation/iPreparationTool';
import {
  isBlank,
  RequiredFields,
} from '../../../services/a11y/required-fields.service';
import { appText } from '../../../services/i18n/app-language';
import { UIAlert } from '../../../services/uiAlert';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIToast } from '../../../services/uiToast';
import { DeepReadonly } from '../../../stores/core/read-only';
import { PreparationCommands } from '../../../stores/preparations/preparation-commands';

interface StoredMethod {
  readonly config: { readonly uuid: string };
}

/**
 * The name of an accessory of a stored method, in a sheet: of one it has, or of a new one.
 * "Save" stores it at once and the sheet stays open when that fails.
 */
@Component({
  selector: 'app-preparation-edit-tool',
  templateUrl: './preparation-edit-tool.component.html',
  styleUrl: './preparation-edit-tool.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    TranslatePipe,
    IonContent,
    IonTextarea,
    OneLineDirective,
    SheetEdgeComponent,
    SheetHeadComponent,
    SheetKeysComponent,
  ],
})
export class PreparationEditToolComponent {
  private readonly requiredFields = inject(RequiredFields);
  private readonly host =
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly modalController = inject(ModalController);
  private readonly uiToast = inject(UIToast);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly preparationCommands = inject(PreparationCommands);
  private readonly uiAlert = inject(UIAlert);
  private readonly t = appText();

  public static readonly COMPONENT_ID: string = 'preparation-edit-tool';

  /** Only its uuid is used, so nothing else of the method is stored here. */
  public readonly preparation = input.required<StoredMethod>();
  /** The accessory to rename; none for a new one. */
  public readonly preparationTool = input<DeepReadonly<IPreparationTool>>();

  /** The name as typed. */
  public readonly name = linkedSignal(() => this.preparationTool()?.name ?? '');
  private readonly saving = signal(false);
  protected readonly title = computed(() =>
    this.preparationTool()
      ? 'PREPARATION_TOOL_EDIT_TITLE'
      : 'PREPARATION_FORM_TOOLS_NEW',
  );
  protected readonly keys = computed((): SheetKey[] => [
    {
      press: 'save',
      text: this.t('SAVE'),
      isMain: true,
      isWaiting: this.saving(),
    },
  ]);

  /** Opens the sheet for `tool` of the method, or for a new one. */
  public static async open(
    modalController: ModalController,
    tablet: boolean,
    preparation: StoredMethod,
    preparationTool?: DeepReadonly<IPreparationTool>,
  ): Promise<void> {
    await openSheet(modalController, {
      component: PreparationEditToolComponent,
      props: {
        preparation,
        ...(preparationTool ? { preparationTool } : {}),
      },
      id: PreparationEditToolComponent.COMPONENT_ID,
      tablet,
    });
  }

  public ionViewWillEnter(): void {
    if (this.preparationTool()) {
      this.track('EDIT_TOOL');
    }
  }

  /** A new one has nothing to read first: its name can be typed at once. */
  public ionViewDidEnter(): void {
    if (!this.preparationTool()) {
      void this.host.querySelector('ion-textarea')?.setFocus();
    }
  }

  /** The sheet closes when the accessory was stored and stays open otherwise. */
  public async save(): Promise<void> {
    if (this.saving()) {
      return;
    }
    if (isBlank(this.name())) {
      await this.requiredFields.report(this.host);
      return;
    }
    this.saving.set(true);
    const stored = await storedOrReported(this.uiAlert, () =>
      this.preparationCommands.saveTool(
        this.preparation().config.uuid,
        this.named(),
      ),
    );
    if (!stored) {
      this.saving.set(false);
      return;
    }
    if (this.preparationTool()) {
      void this.uiToast.showInfoToast(
        'TOAST_PREPARATION_TOOL_EDITED_SUCCESSFULLY',
      );
      this.track('EDIT_TOOL_FINISH');
    }
    this.dismiss(true);
  }

  public dismiss(_stored = false): void {
    void this.modalController.dismiss(
      {
        dismissed: true,
      },
      _stored ? 'saved' : undefined,
      PreparationEditToolComponent.COMPONENT_ID,
    );
  }

  private named(): IPreparationTool {
    const tool = this.preparationTool();
    return tool
      ? { ...tool, name: this.name() }
      : {
          name: this.name().trim(),
          archived: false,
          config: {
            uuid: crypto.randomUUID(),
            unix_timestamp: Math.floor(Date.now() / 1000),
          },
        };
  }

  private track(action: 'EDIT_TOOL' | 'EDIT_TOOL_FINISH'): void {
    this.uiAnalytics.trackEvent(
      PREPARATION_TRACKING.TITLE,
      PREPARATION_TRACKING.ACTIONS[action],
    );
  }
}
