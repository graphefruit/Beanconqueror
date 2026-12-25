import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  output,
  viewChild,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { refreshOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { Announcer } from '../../../../services/a11y/announcer.service';
import { focusAfterRender } from '../../../../services/a11y/focus-when-shown';
import { appText } from '../../../../services/i18n/app-language';
import type { FieldView } from '../../../../stores/brews/field-view';
import type { ClockField, ClockPress, Told } from '../told';
import { FieldCellComponent } from './field-cell.component';

interface ClockKey {
  readonly press: ClockPress;
  /** The key of its name, to which that of the field is added. */
  readonly name: string;
  readonly icon: string;
}

const START: ClockKey = {
  press: 'start',
  name: 'A11Y.START_TIMER',
  icon: 'beanconqueror-nodo-stopwatch-play',
};
/** From a time that somebody has taken or typed for this very brew. */
const RESUME: ClockKey = { ...START, name: 'A11Y.RESUME_TIMER' };
const PAUSE: ClockKey = {
  press: 'pause',
  name: 'A11Y.PAUSE_TIMER',
  icon: 'beanconqueror-nodo-stopwatch-pause',
};

/**
 * The box of a time that a clock of its own can take: started, paused, gone on with or brought back
 * to nothing, or typed like any other time.
 */
@Component({
  selector: 'app-field-clock',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FieldCellComponent, IonIcon, TranslatePipe],
  templateUrl: './field-clock.component.html',
  styles: ':host { display: contents; }',
})
export class FieldClockComponent {
  private readonly injector = inject(Injector);
  private readonly announcer = inject(Announcer);
  private readonly translated = appText();

  public readonly view = input.required<FieldView>();
  public readonly told = output<Told>();

  private readonly mainKey =
    viewChild.required<ElementRef<HTMLButtonElement>>('mainKey');
  private readonly runs = computed(() => this.view().state === 'runs');
  protected readonly main = computed(() => {
    if (this.runs()) {
      return PAUSE;
    }
    return this.view().from === 'own' ? RESUME : START;
  });
  protected readonly canReset = computed(
    () => !this.runs() && this.view().text !== '',
  );

  public constructor() {
    addIcons({ refreshOutline });
  }

  protected press(press: ClockPress): void {
    const field = this.view().key as ClockField;
    this.told.emit({ do: 'clock', field, press });
    if (press === 'reset') {
      // Its key goes with the time.
      focusAfterRender(this.injector, () => this.mainKey().nativeElement);
    }
    afterNextRender(() => this.say(), { injector: this.injector });
  }

  /** What has come of a press, as each second of a clock would be too much to hear. */
  private say(): void {
    const { label, text } = this.view();
    const time = text || this.translated('A11Y.CELL_EMPTY');
    this.announcer.announce(
      this.translated('A11Y.CELL_VALUE', {
        label: this.translated(label),
        value: this.runs() ? this.translated('BREW_FIELD.RUNS') : time,
      }),
    );
  }
}
