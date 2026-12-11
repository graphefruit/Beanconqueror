import { DecimalPipe } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  Input,
  OnInit,
  signal,
  ViewChild,
} from '@angular/core';

import {
  IonBadge,
  IonCol,
  IonGrid,
  IonIcon,
  IonItem,
  IonLabel,
  IonRadio,
  IonRow,
  IonText,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { analyticsOutline, heart, trophy } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';
import { NgxStarsModule } from 'ngx-stars';

import { Bean } from '../../classes/bean/bean';
import { Brew } from '../../classes/brew/brew';
import { Graph } from '../../classes/graph/graph';
import { Mill } from '../../classes/mill/mill';
import { Preparation } from '../../classes/preparation/preparation';
import { Settings } from '../../classes/settings/settings';
import { StarsNameDirective } from '../../directive/stars-name.directive';
import { BREW_FUNCTION_PIPE_ENUM } from '../../enums/brews/brewFunctionPipe';
import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import { BrewFieldVisiblePipe } from '../../pipes/brew/brewFieldVisible';
import { BrewFunction } from '../../pipes/brew/brewFunction';
import { FormatDatePipe } from '../../pipes/formatDate';
import { ToFixedPipe } from '../../pipes/toFixed';
import { BrewBeanNames } from '../../services/brewBeanNames/brew-bean-names';
import { UIBrewHelper } from '../../services/uiBrewHelper';
import { UIHelper } from '../../services/uiHelper';
import { UISettingsStorage } from '../../services/uiSettingsStorage';
import { BrewBeansView } from '../../stores/brews/brew-bean-names';
import { ratingAsStars } from '../../stores/settings/settings-view-rules';
import { GraphDisplayCardComponent } from '../graph-display-card/graph-display-card.component';

@Component({
  selector: 'brew-graph-reference-card',
  templateUrl: './brew-graph-reference-card.component.html',
  styleUrls: ['./brew-graph-reference-card.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    NgxStarsModule,
    StarsNameDirective,
    GraphDisplayCardComponent,
    DecimalPipe,
    TranslatePipe,
    FormatDatePipe,
    ToFixedPipe,
    BrewFieldVisiblePipe,
    BrewFunction,
    IonItem,
    IonRadio,
    IonGrid,
    IonRow,
    IonCol,
    IonIcon,
    IonBadge,
    IonLabel,
    IonText,
  ],
})
export class BrewGraphReferenceCardComponent implements OnInit {
  private readonly uiSettingsStorage = inject(UISettingsStorage);
  protected readonly uiBrewHelper = inject(UIBrewHelper);
  protected readonly uiHelper = inject(UIHelper);
  private readonly beanNames = inject(BrewBeanNames);

  @Input() public brew: Brew;
  @Input() public graph: Graph;
  public PREPARATION_STYLE_TYPE = PREPARATION_STYLE_TYPE;
  public settings: Settings;

  public radioSelection: string;

  @ViewChild('radioEl', { read: ElementRef, static: true })
  public radioEl: ElementRef;

  @ViewChild('ionItemEl', { read: ElementRef, static: false })
  public ionItemEl: ElementRef;

  /** Only for a single bean: roaster and roast date belong to one. */
  public bean: Bean;
  public beans: BrewBeansView;
  public preparation: Preparation;
  public mill: Mill;

  public isGraph: boolean;
  public isCustomRatingRange: boolean;

  /**
   * The width of the card's content, measured from its row. A signal: read
   * from the layout in the template it changed while the chooser was checked.
   */
  protected readonly contentWidth = signal(0);

  constructor() {
    addIcons({ trophy, heart, analyticsOutline });
    const observer = new ResizeObserver(() => {
      const width = this.ionItemEl?.nativeElement?.offsetWidth ?? 0;
      this.contentWidth.set(width > 0 ? width - 50 : 0);
    });
    afterNextRender(() => observer.observe(this.ionItemEl.nativeElement));
    inject(DestroyRef).onDestroy(() => observer.disconnect());
  }

  public async ngOnInit() {
    this.settings = this.uiSettingsStorage.getSettings();

    if (this.brew) {
      this.beans = this.beanNames.view(this.brew);
      this.bean =
        this.beans.shares.length === 0 ? this.brew.getBean() : undefined;
      this.preparation = this.brew.getPreparation();
      this.mill = this.brew.getMill();
    }

    this.isGraph = this.isGraphType();
    this.isCustomRatingRange = this.hasCustomRatingRange();
  }

  public isGraphType() {
    if (this.graph !== null && this.graph !== undefined) {
      return true;
    }
    return false;
  }
  public hasCustomRatingRange(): boolean {
    return (
      !!this.settings &&
      !ratingAsStars(this.settings.brew_rating, this.settings.brew_rating_steps)
    );
  }

  protected readonly BREW_FUNCTION_PIPE_ENUM = BREW_FUNCTION_PIPE_ENUM;
}
