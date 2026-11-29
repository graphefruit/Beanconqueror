import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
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
import { storedOrReported } from '../../../classes/storedOrReported';
import { DisableDoubleClickDirective } from '../../../directive/disable-double-click.directive';
import { RangeNameDirective } from '../../../directive/range-name.directive';
import { StarsNameDirective } from '../../../directive/stars-name.directive';
import { IBrew } from '../../../interfaces/brew/iBrew';
import { ToFixedPipe } from '../../../pipes/toFixed';
import { UIAlert } from '../../../services/uiAlert';
import { UIHelper } from '../../../services/uiHelper';
import { BrewCommands } from '../../../stores/brews/brew-commands';
import { SettingsStore } from '../../../stores/settings/settings.store';

@Component({
  selector: 'app-brew-rating',
  templateUrl: './brew-rating.component.html',
  styleUrls: ['./brew-rating.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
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
  private readonly settings = inject(SettingsStore).settings;
  private readonly modalController = inject(ModalController);
  private readonly brewCommands = inject(BrewCommands);
  private readonly uiAlert = inject(UIAlert);

  public static COMPONENT_ID = 'brew-rating';
  protected readonly maxBrewRating = computed(
    () => this.settings().brew_rating,
  );
  protected readonly ratingSteps = computed(
    () => this.settings().brew_rating_steps,
  );
  /** Stars only stand for the default scale of five whole points. */
  protected readonly showStars = computed(
    () => this.maxBrewRating() === 5 && this.ratingSteps() === 1,
  );
  /** The rating and note as entered; the sheet saves only these. */
  public data: Brew = new Brew();
  @ViewChild('brewStars', { read: NgxStarsComponent, static: false })
  public brewStars: NgxStarsComponent;

  public readonly brew = input<IBrew>();

  public pinFormatter(value: any) {
    const parsedFloat = parseFloat(value);
    if (isNaN(parsedFloat)) {
      return `${0}`;
    }
    const newValue = +parsedFloat.toFixed(2);
    return `${newValue}`;
  }

  public ngOnInit() {
    const brew = this.brew();
    if (brew !== undefined) {
      this.data.initializeByObject(this.uiHelper.cloneData(brew));
    }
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
