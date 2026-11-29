import {
  ChangeDetectionStrategy,
  Component,
  inject,
  Input,
  OnInit,
  ViewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

import {
  IonBadge,
  IonButton,
  IonCol,
  IonContent,
  IonHeader,
  IonItem,
  IonLabel,
  IonRange,
  IonRow,
  IonTextarea,
  ModalController,
} from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';
import { NgxStarsComponent, NgxStarsModule } from 'ngx-stars';

import { Brew } from '../../../classes/brew/brew';
import { Settings } from '../../../classes/settings/settings';
import { storedOrReported } from '../../../classes/storedOrReported';
import { DisableDoubleClickDirective } from '../../../directive/disable-double-click.directive';
import { RangeNameDirective } from '../../../directive/range-name.directive';
import { StarsNameDirective } from '../../../directive/stars-name.directive';
import { IBrew } from '../../../interfaces/brew/iBrew';
import { ToFixedPipe } from '../../../pipes/toFixed';
import { UIAlert } from '../../../services/uiAlert';
import { UIHelper } from '../../../services/uiHelper';
import { UISettingsStorage } from '../../../services/uiSettingsStorage';
import { BrewCommands } from '../../../stores/brews/brew-commands';

@Component({
  selector: 'app-brew-rating',
  templateUrl: './brew-rating.component.html',
  styleUrls: ['./brew-rating.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    FormsModule,
    NgxStarsModule,
    StarsNameDirective,
    DisableDoubleClickDirective,
    TranslatePipe,
    ToFixedPipe,
    IonHeader,
    IonContent,
    IonItem,
    IonLabel,
    IonBadge,
    IonRange,
    RangeNameDirective,
    IonTextarea,
    IonRow,
    IonCol,
    IonButton,
  ],
})
export class BrewRatingComponent implements OnInit {
  readonly uiHelper = inject(UIHelper);
  private readonly uiSettingsStorage = inject(UISettingsStorage);
  private readonly modalController = inject(ModalController);
  private readonly brewCommands = inject(BrewCommands);
  private readonly uiAlert = inject(UIAlert);

  public static COMPONENT_ID = 'brew-rating';
  public maxBrewRating = 5;
  public settings: Settings;
  public data: Brew = new Brew();
  @ViewChild('brewStars', { read: NgxStarsComponent, static: false })
  public brewStars: NgxStarsComponent;

  @Input() public brew: IBrew;

  public pinFormatter(value: any) {
    const parsedFloat = parseFloat(value);
    if (isNaN(parsedFloat)) {
      return `${0}`;
    }
    const newValue = +parsedFloat.toFixed(2);
    return `${newValue}`;
  }

  public ngOnInit() {
    const brew: IBrew = this.uiHelper.cloneData(this.brew);

    if (brew !== undefined) {
      this.data.initializeByObject(brew);
    }
    this.settings = this.uiSettingsStorage.getSettings();

    this.maxBrewRating = this.settings.brew_rating;
  }
  public changedRating() {
    if (typeof this.brewStars !== 'undefined') {
      this.brewStars.setRating(this.data.rating);
    }
  }
  /** Stays open when the rating was not saved, so nothing of it is lost. */
  public async save() {
    const saved = await storedOrReported(this.uiAlert, () =>
      this.brewCommands.rate(
        this.data.config.uuid,
        this.data.rating,
        this.data.note,
      ),
    );
    if (saved) {
      this.dismiss();
    }
  }
  public dismiss(): void {
    this.modalController.dismiss(
      {
        dismissed: true,
      },
      undefined,
      BrewRatingComponent.COMPONENT_ID,
    );
  }
}
