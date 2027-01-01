import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  output,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { warningOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { StepButtonsComponent } from '../../../../components/ui/step-buttons/step-buttons.component';
import type { Told } from '../told';
import { EarlierGrindsComponent } from './earlier-grinds.component';
import type { GrindView } from './grind-view';
import { hasEarlier, typedGrind } from './grind-view-rules';
import { isMissing } from './plate-number-rules';
import { PlateValueComponent } from './plate-value.component';

let nextId = 0;

/**
 * The grind size, which leads the plate: its number with a step finer and coarser for the thumb,
 * beside it what the bean was ground at before.
 */
@Component({
  selector: 'app-grind-row',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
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
  public readonly told = output<Told>();

  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly hintId = `grind-row-${nextId++}-hint`;

  protected readonly isEmpty = computed(() => isMissing(this.grind().size));
  /** Five signs and more need smaller ones, also where only a step makes them so many. */
  protected readonly isLong = computed(() => {
    const { size, widest = size.text } = this.grind();
    return widest.length > 4;
  });
  protected readonly hasEarlier = computed(() => hasEarlier(this.grind()));
  public constructor() {
    addIcons({ warningOutline });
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

  /** Not on the number: that would bring up a keyboard nobody has asked for. */
  private keepFocus(focused: Element): void {
    if (focused.getClientRects().length === 0) {
      const { nativeElement } = this.host;
      nativeElement
        .querySelector<HTMLElement>('app-step-buttons button')
        ?.focus();
    }
  }
}
