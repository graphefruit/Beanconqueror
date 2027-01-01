import { NgTemplateOutlet } from '@angular/common';
import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { IonContent, IonHeader, IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { swapHorizontalOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { afterFrame } from '../../../classes/angular/after-frame';
import {
  NoteLineComponent,
  type NoteAction,
} from '../../../components/brews/note-line/note-line.component';
import { footFlowsOf } from '../../../components/ui/page-foot/page-foot';
import { focusAfterRender } from '../../../services/a11y/focus-when-shown';
import { appText } from '../../../services/i18n/app-language';
import { liveBarShare } from '../../../stores/brews/live-view-rules';
import { injectFooterShown } from '../brew-footer';
import { AutomaticSave } from './automatic-save';
import { BrewEntryState } from './brew-entry-state';
import { BrewFormActions } from './brew-form-actions';
import { BrewFormBar } from './brew-form-bar';
import { BrewFormChart } from './brew-form-chart';
import { BrewFormLive } from './brew-form-live';
import { BREW_FORM_MODE } from './brew-form-mode';
import { BrewFormSave } from './brew-form-save';
import { BREW_SESSION } from './brew-form-session';
import { BrewFormSources } from './brew-form-sources';
import { BrewFormView } from './brew-form-view';
import { brewSuggestions } from './brew-suggestions';
import { AdjustLineComponent } from './cards/adjust-line.component';
import { BrewingCardComponent } from './cards/brewing-card.component';
import { FieldsCardComponent } from './cards/fields-card.component';
import { GraphCardComponent } from './cards/graph-card.component';
import { GrindCardComponent } from './cards/grind-card.component';
import { MeasuringCardComponent } from './cards/measuring-card.component';
import { RatingCardComponent } from './cards/rating-card.component';
import type { RatingScale } from './cards/rating-rules';
import { FormFootComponent } from './form-foot.component';
import { FormHeadComponent } from './form-head.component';
import { FormLineComponent } from './form-line.component';
import { FormLiveComponent } from './form-live.component';
import { BrewChoicesComponent } from './head/brew-choices.component';
import { LiveLayer } from './live-layer';
import { BrewPlateComponent } from './plate/brew-plate.component';
import { ResultPlateComponent } from './plate/result-plate.component';
import type { Told } from './told';

/**
 * The form of a brew, a new one or a stored one: its head, the plate and the cards on the paper
 * below it, the live view over both, and the bar at the foot. It gives each part its data and
 * hands on what the parts tell; what the brew is, and what happens to it, is known elsewhere.
 */
@Component({
  selector: 'app-brew-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AdjustLineComponent,
    BrewChoicesComponent,
    BrewingCardComponent,
    BrewPlateComponent,
    FieldsCardComponent,
    FormFootComponent,
    FormHeadComponent,
    FormLineComponent,
    FormLiveComponent,
    GraphCardComponent,
    GrindCardComponent,
    IonContent,
    IonHeader,
    IonIcon,
    MeasuringCardComponent,
    NgTemplateOutlet,
    NoteLineComponent,
    RatingCardComponent,
    ResultPlateComponent,
    TranslatePipe,
  ],
  templateUrl: './brew-form.component.html',
  styleUrl: './brew-form.component.scss',
  // Whatever is still changed would not be stored any more.
  host: { '[inert]': 'saving.isSaving()' },
})
export class BrewFormComponent {
  private readonly actions = inject(BrewFormActions);
  private readonly brew = inject(BrewEntryState);
  private readonly settings = inject(BrewFormSources).settings;
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly text = appText();
  protected readonly session = inject(BREW_SESSION);
  protected readonly title = inject(BREW_FORM_MODE).title;
  protected readonly view = inject(BrewFormView);
  protected readonly bar = inject(BrewFormBar);
  protected readonly chart = inject(BrewFormChart);
  protected readonly live = inject(LiveLayer);
  protected readonly liveView = inject(BrewFormLive);
  protected readonly countdown = inject(AutomaticSave).secondsLeft;
  protected readonly saving = inject(BrewFormSave);
  protected readonly suggestions = brewSuggestions();

  protected readonly phase = computed(() => this.session.state().phase);

  /**
   * How many cards can stand by now: at first they come one after the other, each in a task of
   * its own, and later ones at once.
   */
  private readonly standing = signal(0);
  protected readonly isFilled = computed(
    () => this.standing() >= this.view.cards().length,
  );
  protected readonly cards = computed(() =>
    this.view.cards().slice(0, this.standing()),
  );

  private readonly isQuiet = signal(false);
  /** It is built once the form is quiet, or at once where somebody is quicker. */
  protected readonly isLiveDue = computed(
    () => this.live.isOpen() || (this.isQuiet() && this.phase() === 'before'),
  );

  private readonly plate = viewChild(BrewPlateComponent);
  private readonly foot = viewChild(FormFootComponent, { read: ElementRef });
  private readonly isFootHigh = footFlowsOf(
    () => this.foot()?.nativeElement as HTMLElement | undefined,
    false,
  );
  /** A foot that would take half of the screen is the end of the paper, but not in a brew. */
  protected readonly footFlows = computed(
    () => this.isFootHigh() && !this.view.isLocked() && !this.live.isOpen(),
  );
  protected readonly isFootShown = injectFooterShown(this.phase);

  protected readonly reference = computed(() => this.brew.entry().reference);
  protected readonly photos = computed(() => this.brew.entry().photos);
  protected readonly ratingScale = computed<RatingScale>(() => ({
    max: this.settings().brew_rating,
    step: this.settings().brew_rating_steps,
  }));
  protected readonly undo = computed<NoteAction<'undo'>[]>(() => [
    {
      press: 'undo',
      text: this.text('TOAST_UNDO_BUTTON'),
      said: `${this.text('TOAST_UNDO_BUTTON')}: ${this.view.changed()?.title ?? ''}`,
    },
  ]);

  public constructor() {
    addIcons({ swapHorizontalOutline });
    this.placeNextCard();
    // In its other place the foot is drawn anew. Runs before that, while its key has the focus.
    effect(() => {
      this.footFlows();
      const foot = () => this.foot()?.nativeElement as HTMLElement | undefined;
      if (untracked(foot)?.contains(document.activeElement)) {
        focusAfterRender(this.injector, () =>
          foot()?.querySelector<HTMLElement>('.main'),
        );
      }
    });
    // By no signal, as each reading would draw the plate anew then.
    this.session.readings.changes$
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.fillPlate());
    afterRenderEffect(() => this.fillPlate());
  }

  protected run(told: Told): void {
    this.actions.run(told);
  }

  /** The bar on the plate, as long as somebody sees it: the live view has one of its own. */
  private fillPlate(): void {
    const plate = this.plate();
    const target = this.chart.target();
    if (plate && !this.live.covers()) {
      const reading = this.session.readings.latest();
      plate.fill(target ? liveBarShare(target, reading) : 0);
    }
  }

  private placeNextCard(): void {
    afterFrame(() => {
      this.standing.update((cards) => cards + 1);
      if (this.isFilled()) {
        this.standing.set(Number.POSITIVE_INFINITY);
        afterFrame(() => this.isQuiet.set(true), this.destroyRef);
      } else {
        this.placeNextCard();
      }
    }, this.destroyRef);
  }
}
