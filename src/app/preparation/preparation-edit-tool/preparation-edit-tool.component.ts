import {
  ChangeDetectionStrategy,
  Component,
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

import { storedOrReported } from '../../../classes/storedOrReported';
import { SheetCloseButtonComponent } from '../../../components/sheet-close-button/sheet-close-button.component';
import PREPARATION_TRACKING from '../../../data/tracking/preparationTracking';
import { IPreparationTool } from '../../../interfaces/preparation/iPreparationTool';
import { RequiredFields } from '../../../services/a11y/required-fields.service';
import { UIAlert } from '../../../services/uiAlert';
import { UIAnalytics } from '../../../services/uiAnalytics';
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

  public ionViewWillEnter(): void {
    this.uiAnalytics.trackEvent(
      PREPARATION_TRACKING.TITLE,
      PREPARATION_TRACKING.ACTIONS.EDIT_TOOL,
    );
  }

  /** The dialog closes when the tool was stored and stays open otherwise. */
  public async editTool(): Promise<void> {
    if (this.name().trim() === '') {
      await this.requiredFields.report(this.host);
      return;
    }
    const tool: IPreparationTool = {
      ...this.preparationTool(),
      name: this.name(),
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
