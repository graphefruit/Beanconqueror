import { ChangeDetectionStrategy, Component } from '@angular/core';
import { FormsModule } from '@angular/forms';

import {
  IonCard,
  IonCardContent,
  IonCardTitle,
  IonCheckbox,
  IonItem,
  IonSelect,
  IonSelectOption,
} from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { ControlDescriptionDirective } from '../../../directive/control-description.directive';
import { SelectLabelDirective } from '../../../directive/select-label.directive';
import { STATISTIC_BEAN_DATE_FIELD_ENUM } from '../../../enums/settings/statisticBeanDateField';
import { SettingsEditor } from '../settings-editor';

@Component({
  selector: 'app-settings-statistics',
  templateUrl: './settings-statistics.component.html',
  styleUrl: './settings-section.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    TranslatePipe,
    ControlDescriptionDirective,
    SelectLabelDirective,
    IonCard,
    IonCardContent,
    IonCardTitle,
    IonCheckbox,
    IonItem,
    IonSelect,
    IonSelectOption,
  ],
})
export class SettingsStatisticsComponent {
  protected readonly editor = new SettingsEditor();
  protected readonly settings = this.editor.settings;
  protected readonly STATISTIC_BEAN_DATE_FIELD_ENUM =
    STATISTIC_BEAN_DATE_FIELD_ENUM;
}
