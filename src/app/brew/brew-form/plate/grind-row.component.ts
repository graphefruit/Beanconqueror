import {
  afterNextRender,
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  output,
  viewChild,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { warningOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { fitLine } from '../../../../components/ui/brew-bar/fit-line';
import { appText } from '../../../../services/i18n/app-language';
import { NO_VALUE } from '../../../../stores/core/number-text';
import type { Told } from '../told';
import { ChosenNameComponent } from './chosen-name.component';
import { EarlierGrindsComponent } from './earlier-grinds.component';
import { fitTexts } from './fit-texts';
import type { GrindView } from './grind-view';
import { hasEarlier, typedGrind } from './grind-view-rules';
import { isMissing } from './plate-number-rules';
import { PlateValueComponent } from './plate-value.component';
import { StepButtonsComponent } from './step-buttons.component';

let nextId = 0;

/**
 * The grind size, which leads the plate: its number with a step finer and coarser for the thumb,
 * beside it what the bean was ground at before, and the grinder that it is for. That stands below
 * the number where it finds no room beside it, and no name is ever cut.
 */
@Component({
  selector: 'app-grind-row',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ChosenNameComponent,
    EarlierGrindsComponent,
    IonIcon,
    PlateValueComponent,
    StepButtonsComponent,
    TranslatePipe,
  ],
  templateUrl: './grind-row.component.html',
  styleUrls: ['./grind-row.component.scss', './grind-row-narrow.scss'],
})
export class GrindRowComponent {
  public readonly grind = input.required<GrindView>();
  /** From the tap on "Start" until the shot is over its grinder cannot be chosen. */
  public readonly locked = input(false, { transform: booleanAttribute });
  public readonly told = output<Told>();

  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly room = viewChild.required<ElementRef<HTMLElement>>('room');
  private readonly name = viewChild(ChosenNameComponent, { read: ElementRef });

  private readonly ownId = `grind-row-${nextId++}`;
  protected readonly hintId = `${this.ownId}-hint`;
  protected readonly noteId = `${this.ownId}-note`;

  protected readonly isEmpty = computed(() => isMissing(this.grind().size));
  /** Five signs and more need smaller ones, also where only a step makes them so many. */
  protected readonly isLong = computed(() => {
    const { size, widest = size.text } = this.grind();
    return widest.length > 4;
  });
  protected readonly hasEarlier = computed(() => hasEarlier(this.grind()));
  protected readonly millNames = computed(() => {
    const { name, detail } = this.grind().mill;
    return [name || NO_VALUE, ...(detail ? [detail] : [])];
  });
  /** What a screen reader says of the grinder besides. */
  protected readonly note = computed(() => {
    const { mill } = this.grind();
    return this.locked()
      ? 'BREW_FIELD.LOCKED'
      : mill?.fresh
        ? 'BREW_PLATE.FRESH'
        : undefined;
  });

  public constructor() {
    addIcons({ warningOutline });
    const text = appText();
    // The name of the number is one of the texts that take room from the grinder.
    fitTexts(
      this.room,
      () => text(this.grind().size.label),
      () => this.fit(),
    );
    // Runs before the row is drawn anew: the key that was tapped can go with what it has done.
    effect(() => {
      this.grind();
      const focused = document.activeElement;
      if (this.host.nativeElement.contains(focused)) {
        afterNextRender(() => this.keepFocus(focused), {
          injector: this.injector,
        });
      }
    });
  }

  protected tell(told: Told): void {
    this.told.emit(
      told.do === 'enter'
        ? { ...told, text: typedGrind(told.text, this.grind().ownUnit) }
        : told,
    );
  }

  /** A number that gets longer takes room from its grinder. */
  protected fitWhatIsTyped(): void {
    afterNextRender(() => this.fit(), { injector: this.injector });
  }

  protected chooseMill(): void {
    if (!this.locked()) {
      this.told.emit({ do: 'open', sheet: 'mill' });
    }
  }

  private fit(): void {
    const name = this.name()?.nativeElement as HTMLElement | undefined;
    if (name) {
      fitLine(name, name, ['below']);
    }
  }

  /** Not on the number: that would bring up a keyboard nobody has asked for. */
  private keepFocus(focused: Element): void {
    if (focused.getClientRects().length === 0) {
      const { nativeElement } = this.host;
      const next =
        nativeElement.querySelector<HTMLElement>('app-step-buttons button') ??
        nativeElement.querySelector<HTMLElement>('.mill');
      next?.focus();
    }
  }
}
