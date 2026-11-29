import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  linkedSignal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

import {
  IonButton,
  IonCol,
  IonContent,
  IonHeader,
  IonInput,
  IonItem,
  IonRow,
  ModalController,
} from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { StorageClass } from '../../../classes/storageClass';
import { storedOrReported } from '../../../classes/storedOrReported';
import { SheetCloseButtonComponent } from '../../../components/sheet-close-button/sheet-close-button.component';
import PREPARATION_TRACKING from '../../../data/tracking/preparationTracking';
import { IPreparationTool } from '../../../interfaces/preparation/iPreparationTool';
import { RequiredFields } from '../../../services/a11y/required-fields.service';
import { UIAlert } from '../../../services/uiAlert';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UISettingsStorage } from '../../../services/uiSettingsStorage';
import { UIToast } from '../../../services/uiToast';
import { PreparationCommands } from '../../../stores/preparations/preparation-commands';

@Component({
  selector: 'app-preparation-edit-tool',
  templateUrl: './preparation-edit-tool.component.html',
  styleUrls: ['./preparation-edit-tool.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    TranslatePipe,
    IonHeader,
    IonContent,
    IonItem,
    IonInput,
    IonRow,
    IonCol,
    IonButton,
    SheetCloseButtonComponent,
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
  private readonly uiSettingsStorage = inject(UISettingsStorage);

  public static readonly COMPONENT_ID: string = 'preparation-edit-tool';

  // Set by the preparation helper through the modal's componentProps. The
  // method is the form's; only its uuid is used, so what is stored here
  // never takes along the form's unsaved changes.
  public readonly preparationTool =
    input.required<Readonly<IPreparationTool>>();
  public readonly preparation = input.required<{
    readonly config: { readonly uuid: string };
  }>();

  /** The name as typed. */
  public readonly name = linkedSignal(() => this.preparationTool().name);
  public readonly archived = computed(() => this.preparationTool().archived);

  public ionViewWillEnter(): void {
    this.uiAnalytics.trackEvent(
      PREPARATION_TRACKING.TITLE,
      PREPARATION_TRACKING.ACTIONS.EDIT_TOOL,
    );
  }

  public async deleteTool(): Promise<void> {
    const choice = await this.uiAlert.showConfirm(
      'DELETE_PREPARATION_TOOL_QUESTION',
      'SURE_QUESTION',
      true,
    );
    if (choice !== 'YES') {
      return;
    }

    this.uiAnalytics.trackEvent(
      PREPARATION_TRACKING.TITLE,
      PREPARATION_TRACKING.ACTIONS.TOOL_DELETED,
    );
    const shown = StorageClass.getMessagesShown();
    if (
      !(await this.preparationCommands.deleteTool(
        this.preparation().config.uuid,
        this.preparationTool().config.uuid,
      ))
    ) {
      // The dialog stays open; a collection that reported the failure has
      // told the user already.
      if (StorageClass.getMessagesShown() === shown) {
        await this.uiAlert.showMessage(
          'ERROR_OCCURED',
          'CARE',
          undefined,
          true,
        );
      }
      return;
    }
    const settings = this.uiSettingsStorage.getSettings();
    settings.resetFilter();
    await this.uiSettingsStorage.saveSettings(settings);

    this.dismiss(true);
  }

  /** Archives or restores the tool, with the name as typed. */
  public async archiveTool(): Promise<void> {
    await this.saveTool(!this.archived());
  }

  public async editTool(): Promise<void> {
    if (this.name().trim() !== '') {
      await this.saveTool(this.archived());
    } else {
      await this.requiredFields.report(this.host);
    }
  }

  /** The dialog closes when the tool was stored and stays open otherwise. */
  private async saveTool(archived: boolean): Promise<void> {
    const tool: IPreparationTool = {
      ...this.preparationTool(),
      name: this.name(),
      archived,
    };
    if (
      !(await storedOrReported(this.uiAlert, () =>
        this.preparationCommands.saveTool(this.preparation().config.uuid, tool),
      ))
    ) {
      return;
    }
    void this.uiToast.showInfoToast(
      'TOAST_PREPARATION_TOOL_EDITED_SUCCESSFULLY',
    );
    this.uiAnalytics.trackEvent(
      PREPARATION_TRACKING.TITLE,
      PREPARATION_TRACKING.ACTIONS.EDIT_TOOL_FINISH,
    );
    this.dismiss(true);
  }

  /** `_stored` tells the form that the stored preparation has changed. */
  public dismiss(_stored = false): void {
    void this.modalController.dismiss(
      {
        dismissed: true,
      },
      _stored ? 'saved' : undefined,
      PreparationEditToolComponent.COMPONENT_ID,
    );
  }
}
