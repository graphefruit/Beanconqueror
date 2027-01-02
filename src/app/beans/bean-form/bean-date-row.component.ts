import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  output,
} from '@angular/core';

import { IonIcon, Platform } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { calendarOutline, closeOutline, warningOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { RecognisedMarkComponent } from '../../../components/ui/recognised-mark/recognised-mark.component';
import { focusAfterRender } from '../../../services/a11y/focus-when-shown';
import {
  pickedDateValue,
  VALUE_PICKER_PORT,
} from '../../../services/ports/value-picker-port';
import { dateShown, quickDate } from '../../../stores/beans/bean-page-rules';
import { AppClock } from '../../../stores/core/app-clock';

let nextId = 0;

/**
 * A date of a bean as a box: while empty with the keys "Today" and "Yesterday", then the
 * date with a × that removes it. A tap anywhere else in the box opens the date picker. The
 * focus goes along when the keys and the date change places.
 */
@Component({
  selector: 'app-bean-date-row',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonIcon, TranslatePipe, RecognisedMarkComponent],
  styleUrl: './bean-date-row.component.scss',
  host: {
    '[class.error]': "error() !== ''",
    '[class.noted]': "(error() || hint()) !== ''",
    '[class.wide]': 'wide()',
  },
  template: `
    <div class="box">
      <div class="parts" [class.unset]="!shown()">
        <span class="label" [id]="labelId">
          <span>{{ label() | translate }}</span>
          @if (shown()) {
            <ion-icon
              class="above"
              name="calendar-outline"
              aria-hidden="true"
            />
          }
          @if (recognised()) {
            <app-recognised-mark [id]="recognisedId" />
          }
        </span>
        @if (shown()) {
          <span class="line">
            <button
              type="button"
              class="date"
              [attr.aria-describedby]="describedBy()"
              [attr.aria-label]="
                'A11Y.CELL_VALUE'
                  | translate: { label: (label() | translate), value: shown() }
              "
              (click)="pick()"
            >
              {{ shown() }}
            </button>
            <button
              type="button"
              class="remove"
              [attr.aria-label]="
                'A11Y.CELL_VALUE'
                  | translate
                    : {
                        label: (label() | translate),
                        value: ('DATE_REMOVE' | translate),
                      }
              "
              (click)="set('')"
            >
              <ion-icon name="close-outline" aria-hidden="true" />
            </button>
            <ion-icon
              class="behind"
              name="calendar-outline"
              aria-hidden="true"
            />
          </span>
        } @else {
          <span class="none" aria-hidden="true">–</span>
          <span class="quick" role="group" [attr.aria-labelledby]="labelId">
            <button type="button" (click)="choose(0)">
              {{ 'TODAY' | translate }}
            </button>
            <button type="button" (click)="choose(1)">
              {{ 'YESTERDAY' | translate }}
            </button>
            <button
              type="button"
              class="pick"
              [attr.aria-label]="'BEAN_PAGE_DATE_PICK' | translate"
              (click)="pick()"
            >
              <ion-icon name="calendar-outline" aria-hidden="true" />
            </button>
          </span>
        }
      </div>
      @if (steady() && shown()) {
        <div class="parts unset room" aria-hidden="true">
          <span class="label">{{ label() | translate }}</span>
          <span class="none">–</span>
          <span class="quick">
            <span class="key">{{ 'TODAY' | translate }}</span>
            <span class="key">{{ 'YESTERDAY' | translate }}</span>
            <span class="pick"><ion-icon name="calendar-outline" /></span>
          </span>
        </div>
      }
    </div>
    @if (error() || hint(); as note) {
      <p class="note" [id]="noteId">
        <ion-icon name="warning-outline" aria-hidden="true" />{{
          note | translate
        }}
      </p>
    }
  `,
})
export class BeanDateRowComponent {
  private readonly platform = inject(Platform);
  private readonly picker = inject(VALUE_PICKER_PORT);
  private readonly clock = inject(AppClock);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  /** Translation key of the label. */
  public readonly label = input.required<string>();
  /** The stored date, '' for none. */
  public readonly value = input<unknown>('');
  /** The date format of the settings. */
  public readonly format = input('DD.MM.YYYY');
  public readonly recognised = input(false);
  /** Translation key of what is wrong with the date; replaces the hint. */
  public readonly error = input('');
  /** Translation key of what to look at; it holds nothing up. */
  public readonly hint = input('');
  /** Takes a row of the grid on its own. */
  public readonly wide = input(false);
  /** Keeps the room of its keys once a date is chosen, so nothing moves under the finger. */
  public readonly steady = input(false);
  public readonly valueChange = output<string>();

  protected readonly labelId = `bean-date-${nextId++}`;
  protected readonly noteId = `${this.labelId}-note`;
  protected readonly recognisedId = `${this.labelId}-recognised`;
  protected readonly describedBy = computed(
    () =>
      [
        this.recognised() ? this.recognisedId : '',
        this.error() || this.hint() ? this.noteId : '',
      ]
        .filter((id) => id)
        .join(' ') || null,
  );
  protected readonly shown = computed(() =>
    dateShown(this.value(), this.format()),
  );

  public constructor() {
    addIcons({ calendarOutline, closeOutline, warningOutline });
  }

  protected choose(daysBack: number): void {
    this.set(quickDate(this.clock.take(), daysBack));
  }

  /**
   * The date picker of the device; in the browser, which has none, the
   * date is now, as before.
   */
  protected async pick(): Promise<void> {
    if (!this.platform.is('capacitor')) {
      this.set(new Date(this.clock.take()).toISOString());
      return;
    }
    const current = this.value();
    const start =
      typeof current === 'string' && current !== ''
        ? new Date(current)
        : new Date(this.clock.take());
    const value = pickedDateValue(await this.picker.pickDate(start));
    if (value !== undefined) {
      this.set(value);
    }
  }

  protected set(value: string): void {
    this.valueChange.emit(value);
    // The keys give way to the date, or back: the focus goes along.
    focusAfterRender(this.injector, () =>
      this.host.nativeElement.querySelector<HTMLElement>('button'),
    );
  }
}
