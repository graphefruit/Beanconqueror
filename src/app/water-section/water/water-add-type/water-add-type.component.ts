import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  input,
  OnInit,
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

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { storedOrReported } from '../../../../classes/storedOrReported';
import { Water } from '../../../../classes/water/water';
import TrackContentImpression from '../../../../data/tracking/trackContentImpression/trackContentImpression';
import WATER_TRACKING from '../../../../data/tracking/waterTracking';
import { DisableDoubleClickDirective } from '../../../../directive/disable-double-click.directive';
import { WATER_TYPES } from '../../../../enums/water/waterTypes';
import { WATER_UNIT } from '../../../../enums/water/waterUnit';
import { WATER_UNIT_TDS } from '../../../../enums/water/waterUnitTds';
import { RequiredFields } from '../../../../services/a11y/required-fields.service';
import { UIAlert } from '../../../../services/uiAlert';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIToast } from '../../../../services/uiToast';
import { WaterCommands } from '../../../../stores/waters/water-commands';

@Component({
  selector: 'water-add-type',
  templateUrl: './water-add-type.component.html',
  styleUrls: ['./water-add-type.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    DisableDoubleClickDirective,
    TranslatePipe,
    IonHeader,
    IonContent,
    IonItem,
    IonInput,
    IonRow,
    IonCol,
    IonButton,
  ],
})
export class WaterAddTypeComponent implements OnInit {
  private readonly requiredFields = inject(RequiredFields);
  private readonly host =
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly modalController = inject(ModalController);
  private readonly waterCommands = inject(WaterCommands);
  private readonly uiToast = inject(UIToast);
  private readonly uiAlert = inject(UIAlert);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly translate = inject(TranslateService);

  public static COMPONENT_ID = 'water-add-type';
  public WATER_TYPES = WATER_TYPES;
  public data: Water = new Water();

  public readonly type = input.required<WATER_TYPES>();

  public ngOnInit() {
    this.data.type = this.type();
    if (this.data.type !== WATER_TYPES.CUSTOM_WATER) {
      this.data.name = this.translate.instant('WATER_TYPE_' + this.data.type);
    }
  }
  public async add() {
    if (this.data.name) {
      this.addWaterIngredientsInformation();
      await this.__add();
    } else {
      await this.requiredFields.report(this.host);
    }
  }
  private addWaterIngredientsInformation() {
    switch (this.data.type) {
      case WATER_TYPES.THIRD_WAVE_WATER_CLASSIC_LIGHT_ROAST_PROFILE:
        /**
         * General Hardness (GH): 220 mg/l
         * Total Alkalinity (KH): 35 mg/l
         * Calcium (Ca): 45 mg/l
         * Magnesium (Mg): 95 mg/l
         * Sodium (Na): 10 mg/l
         * Potassium (K): 0 mg/l
         * Total Dissolved Solids (TDS): 150 mg/l
         */
        this.data.general_hardness = 220;
        this.data.general_hardness_type = 'MG_L' as WATER_UNIT;

        this.data.total_alkalinity = 35;
        this.data.total_alkalinity_type = 'MG_L' as WATER_UNIT;

        this.data.calcium = 45;
        this.data.calcium_type = 'MG_L' as WATER_UNIT;

        this.data.magnesium = 95;
        this.data.magnesium_type = 'MG_L' as WATER_UNIT;

        this.data.sodium = 10;
        this.data.sodium_type = 'MG_L' as WATER_UNIT;

        this.data.potassium = 0;
        this.data.potassium_type = 'MG_L' as WATER_UNIT;

        this.data.tds = 150;
        this.data.tds_type = 'PPM' as WATER_UNIT_TDS;
        this.data.note = 'https://thirdwavewater.com/';
        break;

      case WATER_TYPES.THIRD_WAVE_WATER_MEDIUM_ROAST_PROFILE:
        /**
         * General Hardness (GH): 210 mg/l
         * Total Alkalinity (KH): 85 mg/l
         * Calcium (Ca): 45 mg/l
         * Magnesium (Mg): 90 mg/l
         * Sodium (Na): 0 mg/l
         * Potassium (K): 15 mg/l
         * Total Dissolved Solids (TDS): 150 mg/l
         */
        this.data.general_hardness = 210;
        this.data.general_hardness_type = 'MG_L' as WATER_UNIT;

        this.data.total_alkalinity = 85;
        this.data.total_alkalinity_type = 'MG_L' as WATER_UNIT;

        this.data.calcium = 45;
        this.data.calcium_type = 'MG_L' as WATER_UNIT;

        this.data.magnesium = 90;
        this.data.magnesium_type = 'MG_L' as WATER_UNIT;

        this.data.sodium = 0;
        this.data.sodium_type = 'MG_L' as WATER_UNIT;

        this.data.potassium = 15;
        this.data.potassium_type = 'MG_L' as WATER_UNIT;

        this.data.tds = 150;
        this.data.tds_type = 'PPM' as WATER_UNIT_TDS;
        this.data.note = 'https://thirdwavewater.com/';
        break;

      case WATER_TYPES.THIRD_WAVE_WATER_DARK_ROAST_PROFILE:
        /**
         * General Hardness (GH): 160 mg/l
         * Total Alkalinity (KH): 137 mg/l
         * Calcium (Ca): 40 mg/l
         * Magnesium (Mg): 60 mg/l
         * Sodium (Na): 80 mg/l
         * Potassium (K): 0 mg/l
         * Total Dissolved Solids (TDS): 180 mg/l
         */
        this.data.general_hardness = 160;
        this.data.general_hardness_type = 'MG_L' as WATER_UNIT;

        this.data.total_alkalinity = 137;
        this.data.total_alkalinity_type = 'MG_L' as WATER_UNIT;

        this.data.calcium = 40;
        this.data.calcium_type = 'MG_L' as WATER_UNIT;

        this.data.magnesium = 60;
        this.data.magnesium_type = 'MG_L' as WATER_UNIT;

        this.data.sodium = 80;
        this.data.sodium_type = 'MG_L' as WATER_UNIT;

        this.data.potassium = 0;
        this.data.potassium_type = 'MG_L' as WATER_UNIT;

        this.data.tds = 180;
        this.data.tds_type = 'PPM' as WATER_UNIT_TDS;
        this.data.note = 'https://thirdwavewater.com/';
        break;

      case WATER_TYPES.THIRD_WAVE_WATER_LOW_ACID_PROFILE:
        /**
         * General Hardness (GH): 160 mg/l
         * Total Alkalinity (KH): 180 mg/l
         * Calcium (Ca): 0 mg/l
         * Magnesium (Mg): 60 mg/l
         * Sodium (Na): 80 mg/l
         * Potassium (K): 40 mg/l
         * Total Dissolved Solids (TDS): 220 mg/l
         */
        this.data.general_hardness = 160;
        this.data.general_hardness_type = 'MG_L' as WATER_UNIT;

        this.data.total_alkalinity = 180;
        this.data.total_alkalinity_type = 'MG_L' as WATER_UNIT;

        this.data.calcium = 0;
        this.data.calcium_type = 'MG_L' as WATER_UNIT;

        this.data.magnesium = 60;
        this.data.magnesium_type = 'MG_L' as WATER_UNIT;

        this.data.sodium = 80;
        this.data.sodium_type = 'MG_L' as WATER_UNIT;

        this.data.potassium = 40;
        this.data.potassium_type = 'MG_L' as WATER_UNIT;

        this.data.tds = 220;
        this.data.tds_type = 'PPM' as WATER_UNIT_TDS;
        this.data.note = 'https://thirdwavewater.com/';
        break;

      case WATER_TYPES.THIRD_WAVE_WATER_ESPRESSO_MACHINE_PROFILE:
        /**
         * General Hardness (GH): 210 mg/l
         * Total Alkalinity (KH): 85 mg/l
         * Calcium (Ca): 45 mg/l
         * Magnesium (Mg): 90 mg/l
         * Sodium (Na): 0 mg/l
         * Potassium (K): 15 mg/l
         * Total Dissolved Solids (TDS): 150 mg/l
         */
        this.data.general_hardness = 210;
        this.data.general_hardness_type = 'MG_L' as WATER_UNIT;

        this.data.total_alkalinity = 85;
        this.data.total_alkalinity_type = 'MG_L' as WATER_UNIT;

        this.data.calcium = 45;
        this.data.calcium_type = 'MG_L' as WATER_UNIT;

        this.data.magnesium = 90;
        this.data.magnesium_type = 'MG_L' as WATER_UNIT;

        this.data.sodium = 0;
        this.data.sodium_type = 'MG_L' as WATER_UNIT;

        this.data.potassium = 15;
        this.data.potassium_type = 'MG_L' as WATER_UNIT;

        this.data.tds = 150;
        this.data.tds_type = 'PPM' as WATER_UNIT_TDS;
        this.data.note = 'https://thirdwavewater.com/';
        break;

      case WATER_TYPES.THIRD_WAVE_WATER_COLD_BREW_PROFILE:
        /**
         * General Hardness (GH): 180 mg/l
         * Total Alkalinity (KH): 180 mg/l
         * Calcium (Ca): 0 mg/l
         * Magnesium (Mg): 60 mg/l
         * Sodium (Na): 80 mg/l
         * Potassium (K): 40 mg/l
         * Total Dissolved Solids (TDS): 220 mg/l
         */
        this.data.general_hardness = 180;
        this.data.general_hardness_type = 'MG_L' as WATER_UNIT;

        this.data.total_alkalinity = 180;
        this.data.total_alkalinity_type = 'MG_L' as WATER_UNIT;

        this.data.calcium = 0;
        this.data.calcium_type = 'MG_L' as WATER_UNIT;

        this.data.magnesium = 60;
        this.data.magnesium_type = 'MG_L' as WATER_UNIT;

        this.data.sodium = 80;
        this.data.sodium_type = 'MG_L' as WATER_UNIT;

        this.data.potassium = 40;
        this.data.potassium_type = 'MG_L' as WATER_UNIT;

        this.data.tds = 220;
        this.data.tds_type = 'PPM' as WATER_UNIT_TDS;
        this.data.note = 'https://thirdwavewater.com/';
        break;

      case WATER_TYPES.PURE_COFFEE_WATER:
        this.data.note = 'https://www.purecoffeewater.com/';

        /**
         * General Hardness (GH): 65 mg/l
         * Total Alkalinity (KH): 45 mg/l
         * Total Dissolved Solids (TDS): 110 mg/l
         */
        this.data.general_hardness = 65;
        this.data.general_hardness_type = 'MG_L' as WATER_UNIT;

        this.data.total_alkalinity = 45;
        this.data.total_alkalinity_type = 'MG_L' as WATER_UNIT;

        this.data.calcium = 0;
        this.data.calcium_type = 'MG_L' as WATER_UNIT;

        this.data.magnesium = 16;
        this.data.magnesium_type = 'MG_L' as WATER_UNIT;

        this.data.sodium = 21;
        this.data.sodium_type = 'MG_L' as WATER_UNIT;

        this.data.potassium = 0;
        this.data.potassium_type = 'MG_L' as WATER_UNIT;

        this.data.tds = 110;
        this.data.tds_type = 'PPM' as WATER_UNIT_TDS;
        break;

      case WATER_TYPES.EMPIRICAL_WATER_SPRING:
        /**
         * empirical water SPRING
         * GH: 65.2 mg/L
         * KH: 64.1 mg/L
         * Ca: 17.5 mg/L
         * Mg: 5.2 mg/L
         * Cl: 15.0 mg/L
         * SO4: 20.7 mg/L
         * Na: 17.8 mg/L
         * K: 2.0 mg/L
         * TDS: 156.7 mg/L
         */
        this.data.general_hardness = 65.2;
        this.data.general_hardness_type = 'MG_L' as WATER_UNIT;

        this.data.total_alkalinity = 64.1;
        this.data.total_alkalinity_type = 'MG_L' as WATER_UNIT;

        this.data.calcium = 17.5;
        this.data.calcium_type = 'MG_L' as WATER_UNIT;

        this.data.magnesium = 5.2;
        this.data.magnesium_type = 'MG_L' as WATER_UNIT;

        this.data.chloride = 15;
        this.data.chloride_type = 'MG_L' as WATER_UNIT;

        this.data.sulfate = 20.7;
        this.data.sulfate_type = 'MG_L' as WATER_UNIT;

        this.data.sodium = 17.8;
        this.data.sodium_type = 'MG_L' as WATER_UNIT;

        this.data.potassium = 2;
        this.data.potassium_type = 'MG_L' as WATER_UNIT;

        this.data.tds = 156.7;
        this.data.tds_type = 'PPM' as WATER_UNIT_TDS;

        this.data.note = 'https://empiricalwater.com/';
        break;
      case WATER_TYPES.EMPIRICAL_WATER_GLACIAL:
        /**
         * empirical water GLACIAL
         * GH: 34.6
         * KH: 29.4
         * Ca: 9.3 mg/L
         * Mg: 2.8 mg/L
         * Cl: 6.9 mg/L
         * SO4: 8.8 mg/L
         * Na: 5.7 mg/L
         * K: 1.0 mg/L
         * TDS: 70.2 mg/L
         */
        this.data.general_hardness = 34.6;
        this.data.general_hardness_type = 'MG_L' as WATER_UNIT;

        this.data.total_alkalinity = 29.4;
        this.data.total_alkalinity_type = 'MG_L' as WATER_UNIT;

        this.data.calcium = 9.3;
        this.data.calcium_type = 'MG_L' as WATER_UNIT;

        this.data.magnesium = 2.8;
        this.data.magnesium_type = 'MG_L' as WATER_UNIT;

        this.data.chloride = 6.9;
        this.data.chloride_type = 'MG_L' as WATER_UNIT;

        this.data.sulfate = 8.8;
        this.data.sulfate_type = 'MG_L' as WATER_UNIT;

        this.data.sodium = 5.7;
        this.data.sodium_type = 'MG_L' as WATER_UNIT;

        this.data.potassium = 1;
        this.data.potassium_type = 'MG_L' as WATER_UNIT;

        this.data.tds = 70.2;
        this.data.tds_type = 'PPM' as WATER_UNIT_TDS;
        this.data.note = 'https://empiricalwater.com/';
        break;
      default:
        break;
    }
  }
  public async __add() {
    if (
      !(await storedOrReported(this.uiAlert, () =>
        this.waterCommands.add(this.data),
      ))
    ) {
      return;
    }
    this.uiAnalytics.trackEvent(
      WATER_TRACKING.TITLE,
      WATER_TRACKING.ACTIONS.ADD_FINISH,
    );
    this.uiAnalytics.trackContentImpression(
      TrackContentImpression.STATISTICS_WATER_NAME,
      this.data.name,
    );
    this.uiToast.showInfoToast('TOAST_WATER_ADDED_SUCCESSFULLY');
    this.dismiss(true);
  }

  public dismiss(_added: boolean = false): void {
    this.modalController.dismiss(
      {
        dismissed: true,
        added: _added,
      },
      undefined,
      WaterAddTypeComponent.COMPONENT_ID,
    );
  }
}
