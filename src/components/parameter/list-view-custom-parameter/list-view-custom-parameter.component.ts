import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  inject,
  Input,
  OnInit,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

import { IonCard, IonCheckbox, IonItem, IonTitle } from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { Preparation } from '../../../classes/preparation/preparation';
import { Settings } from '../../../classes/settings/settings';
import { storedOrReported } from '../../../classes/storedOrReported';
import { ControlDescriptionDirective } from '../../../directive/control-description.directive';
import { PREPARATION_STYLE_TYPE } from '../../../enums/preparations/preparationStyleTypes';
import { UIAlert } from '../../../services/uiAlert';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UISettingsStorage } from '../../../services/uiSettingsStorage';
import { PreparationCommands } from '../../../stores/preparations/preparation-commands';

@Component({
  selector: 'list-view-custom-parameter',
  templateUrl: './list-view-custom-parameter.component.html',
  styleUrls: ['./list-view-custom-parameter.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    FormsModule,
    TranslatePipe,
    IonCard,
    IonTitle,
    IonItem,
    IonCheckbox,
    ControlDescriptionDirective,
  ],
})
export class ListViewCustomParameterComponent implements OnInit {
  uiSettingsStorage = inject(UISettingsStorage);
  private readonly preparationCommands = inject(PreparationCommands);
  private readonly uiAlert = inject(UIAlert);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly changeDetectorRef = inject(ChangeDetectorRef);

  @Input() public data: Settings | Preparation;

  public ngOnInit() {}

  public isPreparation() {
    return this.data instanceof Preparation;
  }

  public brewQuantityDisabled(): boolean {
    if (this.isPreparation()) {
      const prep: Preparation = this.data as Preparation;
      return prep.style_type === PREPARATION_STYLE_TYPE.ESPRESSO;
    }
    return false;
  }
  public async save() {
    this.changeDetectorRef.detectChanges();
    if (this.data instanceof Settings) {
      await this.uiSettingsStorage.saveSettings(this.data as Settings);
    } else {
      await storedOrReported(this.uiAlert, () =>
        this.preparationCommands.saveCustomParameters(this.data as Preparation),
      );
    }
  }
}
