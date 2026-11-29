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
  IonCard,
  IonCheckbox,
  IonChip,
  IonCol,
  IonContent,
  IonFooter,
  IonHeader,
  IonIcon,
  IonInput,
  IonItem,
  IonLabel,
  IonRow,
  IonSelect,
  IonSelectOption,
  IonTextarea,
  ModalController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { informationOutline, swapVerticalOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { Preparation } from '../../../classes/preparation/preparation';
import { PreparationTool } from '../../../classes/preparation/preparationTool';
import { storedOrReported } from '../../../classes/storedOrReported';
import { HeaderDismissButtonComponent } from '../../../components/header/header-dismiss-button.component';
import { HeaderComponent } from '../../../components/header/header.component';
import { PhotoAddComponent } from '../../../components/photo-add/photo-add.component';
import PREPARATION_TRACKING from '../../../data/tracking/preparationTracking';
import { ChipButtonDirective } from '../../../directive/chip-button.directive';
import { SelectLabelDirective } from '../../../directive/select-label.directive';
import { TooltipDirective } from '../../../directive/tooltip.directive';
import { PREPARATION_STYLE_TYPE } from '../../../enums/preparations/preparationStyleTypes';
import { environment } from '../../../environments/environment';
import { IPreparation } from '../../../interfaces/preparation/iPreparation';
import { RequiredFields } from '../../../services/a11y/required-fields.service';
import { UIAlert } from '../../../services/uiAlert';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIImage } from '../../../services/uiImage';
import { UIPreparationHelper } from '../../../services/uiPreparationHelper';
import { UIToast } from '../../../services/uiToast';
import { DeepReadonly } from '../../../stores/core/read-only';
import { PreparationCommands } from '../../../stores/preparations/preparation-commands';
import { offeredPreparationTypes } from '../../../stores/preparations/preparation-rules';
import {
  PreparationStore,
  toLegacyPreparation,
} from '../../../stores/preparations/preparation.store';

@Component({
  selector: 'preparation-edit',
  templateUrl: './preparation-edit.component.html',
  styleUrls: ['./preparation-edit.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    TooltipDirective,
    PhotoAddComponent,
    TranslatePipe,
    HeaderComponent,
    HeaderDismissButtonComponent,
    IonHeader,
    IonButton,
    IonIcon,
    IonContent,
    IonCard,
    IonItem,
    IonSelect,
    SelectLabelDirective,
    IonSelectOption,
    IonInput,
    IonLabel,
    IonChip,
    ChipButtonDirective,
    IonCheckbox,
    IonTextarea,
    IonFooter,
    IonRow,
    IonCol,
  ],
})
export class PreparationEditComponent {
  private readonly requiredFields = inject(RequiredFields);
  private readonly host =
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly modalController = inject(ModalController);
  private readonly preparationStore = inject(PreparationStore);
  private readonly preparationCommands = inject(PreparationCommands);
  private readonly uiImage = inject(UIImage);
  private readonly uiToast = inject(UIToast);
  private readonly uiAlert = inject(UIAlert);
  private readonly uiPreparationHelper = inject(UIPreparationHelper);
  private readonly uiAnalytics = inject(UIAnalytics);

  public static COMPONENT_ID: string = 'preparation-edit';
  public PREPARATION_STYLE_TYPE = PREPARATION_STYLE_TYPE;
  public readonly preparation = input.required<DeepReadonly<IPreparation>>();
  /**
   * A copy of the form's own: what is changed here, tools included, stays
   * out of the stored method until saved.
   */
  public readonly data = linkedSignal<Preparation>(() =>
    toLegacyPreparation(this.preparation()),
  );
  /** The tools are changed in place: this copy of the list tells the view. */
  private readonly tools = linkedSignal(() => [...this.data().tools]);
  protected readonly hasTools = computed(() => this.tools().length > 0);
  public readonly activeTools = computed(() =>
    this.tools().filter((e) => e.archived === false),
  );
  public readonly archivedTools = computed(() =>
    this.tools().filter((e) => e.archived === true),
  );
  protected readonly types = offeredPreparationTypes(
    environment.FEATURES_ACTIVE,
  );
  public nextToolName: string = '';
  constructor() {
    addIcons({ swapVerticalOutline, informationOutline });
  }

  public ionViewWillEnter(): void {
    this.uiAnalytics.trackEvent(
      PREPARATION_TRACKING.TITLE,
      PREPARATION_TRACKING.ACTIONS.EDIT,
    );
  }

  public typeChanged(): void {
    this.data().style_type = this.data().getPresetStyleType();
  }

  public async edit(form) {
    if (form.valid) {
      // #196
      this.addTool();
      await this.__edit();
    } else {
      await this.requiredFields.report(this.host);
    }
  }

  public async __edit() {
    const data = this.data();
    if (data.style_type === PREPARATION_STYLE_TYPE.ESPRESSO) {
      data.manage_parameters.brew_beverage_quantity = true;
      data.default_last_coffee_parameters.brew_beverage_quantity = true;

      data.manage_parameters.brew_quantity = false;
      data.default_last_coffee_parameters.brew_quantity = false;
    } else {
      // #598 - We don't need to reset here
      //  this.data.manage_parameters.coffee_first_drip_time = false;
      //this.data.default_last_coffee_parameters.coffee_first_drip_time = false;
    }

    if (
      !(await storedOrReported(this.uiAlert, () =>
        this.preparationCommands.edit(data),
      ))
    ) {
      return;
    }
    await this.uiImage.deleteRemovedPhotos(data);
    this.uiToast.showInfoToast('TOAST_PREPARATION_EDITED_SUCCESSFULLY');
    this.uiAnalytics.trackEvent(
      PREPARATION_TRACKING.TITLE,
      PREPARATION_TRACKING.ACTIONS.EDIT_FINISH,
    );
    this.dismiss();
  }

  public dismiss(): void {
    this.modalController.dismiss(
      {
        dismissed: true,
      },
      undefined,
      PreparationEditComponent.COMPONENT_ID,
    );
  }
  public addTool() {
    const added: boolean = this.data().addTool(this.nextToolName);
    if (added) {
      this.nextToolName = '';
      this.showTools();
    }
  }

  public async sortPreparationTools() {
    await this.uiPreparationHelper.sortPreparationTools(this.data());
    this.showTools();
  }

  public async editTool(_tool: PreparationTool) {
    const data = this.data();
    if (await this.uiPreparationHelper.editPreparationTool(data, _tool)) {
      // Takes over only what the tool dialog stored; the other changes made
      // here stay unsaved.
      const tool = this.preparationStore
        .entries()
        .find((stored) => stored.config.uuid === data.config.uuid)
        ?.tools.find((stored) => stored.config.uuid === _tool.config.uuid);
      if (tool === undefined) {
        data.deleteTool(_tool);
      } else {
        // A copy of its own: the form's tools are changed in place.
        data.updateTool(JSON.parse(JSON.stringify(tool)) as PreparationTool);
      }
      this.showTools();
    }
  }

  private showTools(): void {
    this.tools.set([...this.data().tools]);
  }
}
