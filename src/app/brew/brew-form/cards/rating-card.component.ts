import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  linkedSignal,
  output,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  documentTextOutline,
  heart,
  heartOutline,
  trophy,
  trophyOutline,
} from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { PhotoAddComponent } from '../../../../components/photo-add/photo-add.component';
import { CellGridComponent } from '../../../../components/ui/cell-grid/cell-grid.component';
import { StarRatingComponent } from '../../../../components/ui/star-rating/star-rating.component';
import {
  STEPPER_VALUE_KEY,
  StepperComponent,
} from '../../../../components/ui/stepper/stepper.component';
import type { Suggest } from '../../../../interfaces/suggestion/iSuggestion';
import { Announcer } from '../../../../services/a11y/announcer.service';
import { appLanguage, appText } from '../../../../services/i18n/app-language';
import type { BrewMarks } from '../../../../stores/brews/brew-entry-rules';
import type { FieldView } from '../../../../stores/brews/field-view';
import type { PhotoOwner } from '../../../../stores/photo-rules';
import { BrewFieldComponent } from '../fields/brew-field.component';
import { FieldCellComponent } from '../fields/field-cell.component';
import { formFoot } from '../form-foot';
import type { Told } from '../told';
import {
  fitsStars,
  middleOf,
  NONE_GIVEN,
  pointsOf,
  ratingGiven,
  ratingNotation,
  type RatingScale,
} from './rating-rules';

interface RatedBrew {
  /** The same object from the opening of a brew to its end. */
  readonly brew: PhotoOwner;
  readonly fitsStars: boolean;
}

/** How it tasted: the rating in the line of the heading, below it note, type and photos. */
@Component({
  selector: 'app-rating-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    BrewFieldComponent,
    CellGridComponent,
    FieldCellComponent,
    IonIcon,
    PhotoAddComponent,
    StarRatingComponent,
    StepperComponent,
    TranslatePipe,
  ],
  templateUrl: './rating-card.component.html',
  styleUrl: './rating-card.component.scss',
})
export class RatingCardComponent {
  private readonly host =
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly announcer = inject(Announcer);
  private readonly language = appLanguage();
  private readonly text = appText();

  /** The key of its heading. */
  public readonly title = input.required<string>();
  /** The sign before the heading. */
  public readonly icon = input.required<string>();
  public readonly views = input.required<readonly FieldView[]>();
  public readonly scale = input.required<RatingScale>();
  /** The one object that is changed in place, so it tells `photos` afterwards. */
  public readonly photos = input.required<PhotoOwner>();
  /** Of the bean, which titles a photo that is opened. */
  public readonly name = input('');
  public readonly marks = input.required<BrewMarks>();
  /** Somebody wants to mark the best brew of a bean. */
  public readonly hasBest = input(false);
  /** What earlier brews were. */
  public readonly suggestCoffeeType = input<Suggest>();
  public readonly told = output<Told>();

  protected readonly leftOutId = 'brew-rating-left-out';
  protected readonly rating = computed(() =>
    this.views().find(({ key }) => key === 'rating'),
  );
  protected readonly others = computed(() =>
    this.views().filter(({ key }) => key !== 'rating'),
  );
  protected readonly isLeftOut = computed(
    () => this.rating()?.number === NONE_GIVEN,
  );
  /** Keys that step a rating stay as long as the brew does, whatever they step it to. */
  protected readonly isInStars = linkedSignal<RatedBrew, boolean>({
    source: () => ({
      brew: this.photos(),
      fitsStars: fitsStars(this.rating()?.number, this.scale()),
    }),
    computation: ({ brew, fitsStars: fits }, before) =>
      fits && (before?.source.brew !== brew || before.value),
  });
  protected readonly points = computed(() =>
    pointsOf(this.rating()?.number, this.scale()),
  );
  protected readonly unit = computed(() =>
    this.text('BREW_RATING.OF', { max: this.scale().max }),
  );
  protected readonly notation = computed(() =>
    ratingNotation(this.language(), this.unit()),
  );
  protected readonly middle = computed(() => middleOf(this.scale()));
  protected readonly foot = () => formFoot(this.host.closest('app-brew-form'));

  constructor() {
    addIcons({
      documentTextOutline,
      heart,
      heartOutline,
      trophy,
      trophyOutline,
    });
  }

  protected readonly keys = computed(() => {
    const { favourite, best } = this.marks();
    return [
      {
        as: 'favourite',
        isOn: favourite,
        text: 'BREW_AFTER.FAVOURITE',
        icon: favourite ? 'heart' : 'heart-outline',
      },
      ...(this.hasBest()
        ? [
            {
              as: 'best',
              isOn: best,
              text: 'BREW_AFTER.BEST',
              icon: best ? 'trophy' : 'trophy-outline',
            } as const,
          ]
        : []),
    ] as const;
  });

  /** 0 and null take it back. */
  protected rate(rating: number | null): void {
    const text = ratingGiven(rating, this.language());
    this.told.emit({ do: 'enter', field: 'rating', text });
  }

  /** While a key is held down the next one comes before the last one was said. */
  protected say(rating: string): void {
    this.announcer.announce(rating, 'polite', STEPPER_VALUE_KEY);
  }
}
