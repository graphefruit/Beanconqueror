import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  inputBinding,
  linkedSignal,
  outputBinding,
  untracked,
  viewChild,
  ViewContainerRef,
  type Signal,
  type Type,
} from '@angular/core';

import { IonContent, IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { warningOutline } from 'ionicons/icons';

import { largeTextOf } from '../../../components/ui/cell-grid/large-text';
import { SentenceComponent } from '../../../components/ui/sentence/sentence.component';
import { SheetEdgeComponent } from '../../../components/ui/sheet-edge/sheet-edge.component';
import { SheetHeadComponent } from '../../../components/ui/sheet-head/sheet-head.component';
import { closeSheet } from '../../../components/ui/sheet/open-sheet';
import { sentenceText } from '../../../interfaces/i18n/sentence';
import { Announcer } from '../../../services/a11y/announcer.service';
import { focusWhenShown } from '../../../services/a11y/focus-when-shown';
import { leaveField } from '../../../services/a11y/leave-field';
import type { MachineSheetView } from '../brew-form/machine-sheet-view';
import type {
  ChooseAtMachine,
  MachineErrand,
  MachineSheet,
} from './machine-face';

/** What whoever opens the sheet of a machine does for the part in which something is chosen. */
export interface MachineSheetHost {
  /** That of the machine's own folder; left out where there is nothing to choose. */
  readonly part?: Type<MachineSheet<unknown>>;
  readonly choose: ChooseAtMachine;
  readonly change: (params: unknown) => void;
  /** With the sheet, for what closes it. */
  readonly ask: (errand: MachineErrand, sheet: HTMLElement) => void;
}

/**
 * The sheet of any machine: what is chosen there, to read, or the part in which that kind of
 * machine is set. It stays open while the brew changes behind it and the machine comes or goes,
 * until nothing is left to say of that.
 */
@Component({
  selector: 'app-machine-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    IonContent,
    IonIcon,
    SentenceComponent,
    SheetEdgeComponent,
    SheetHeadComponent,
  ],
  styleUrl: './machine-sheet.component.scss',
  template: `
    @let shown = this.shown();
    <app-sheet-head [title]="shown?.title ?? ''" (closed)="close($event)" />
    <ion-content>
      <app-sheet-edge />
      @if (canChoose()) {
        <ng-container #place />
      } @else if (shown) {
        <!-- At large text the words may scroll: then the keys reach them, too. -->
        <div
          class="read"
          [attr.tabindex]="isLarge() ? 0 : null"
          [attr.role]="isLarge() ? 'region' : null"
          [attr.aria-label]="isLarge() ? shown.title : null"
        >
          @if (shown.away; as away) {
            <p class="away">
              <ion-icon aria-hidden="true" name="warning-outline" />
              <app-sentence [text]="away" />
            </p>
          }
          @if (shown.parts.length > 0) {
            <dl>
              @for (part of shown.parts; track part.name) {
                <div>
                  <dt>{{ part.name }}</dt>
                  <dd><app-sentence [text]="part.value" /></dd>
                </div>
              }
            </dl>
          }
        </div>
      }
    </ion-content>
  `,
})
export class MachineSheetComponent {
  /** As it stands at any moment, so it comes as a signal of its own. */
  public readonly view = input.required<Signal<MachineSheetView | undefined>>();
  public readonly by = input.required<MachineSheetHost>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly announcer = inject(Announcer);
  private readonly place = viewChild('place', { read: ViewContainerRef });
  /** It leaves as it was once there is nothing left to say of the machine. */
  protected readonly shown = linkedSignal<
    MachineSheetView | undefined,
    MachineSheetView | undefined
  >({
    source: () => this.view()(),
    computation: (now, before) => now ?? before?.value,
  });
  private readonly choice = computed(() => this.shown()?.choice);
  protected readonly canChoose = computed(() => this.choice() !== undefined);
  protected readonly isLarge = largeTextOf(() => this.host.nativeElement);

  constructor() {
    addIcons({ warningOutline });
    effect(() => {
      const place = this.place();
      const { part } = this.by();
      if (place && part) {
        untracked(() => this.fill(place, part));
      }
    });
    effect(() => {
      if (!this.view()()) {
        untracked(() => this.close(this.host.nativeElement));
      }
    });
    // Before the part goes, or what is being typed there would go with it.
    effect(() => {
      if (!this.canChoose()) {
        untracked(() => leaveField(this.host.nativeElement));
      }
    });
    let could = false;
    afterRenderEffect(() => {
      const can = this.canChoose();
      if (could && !can) {
        untracked(() => this.sayWhyNot());
      }
      could = can;
    });
  }

  private fill(
    place: ViewContainerRef,
    part: Type<MachineSheet<unknown>>,
  ): void {
    const { choose, change, ask } = this.by();
    place.createComponent(part, {
      bindings: [
        inputBinding('params', () => this.choice().params),
        inputBinding('at', () => this.choice().at),
        inputBinding('choose', () => choose),
        outputBinding('changed', change),
        outputBinding<MachineErrand>('asked', (errand) =>
          ask(errand, this.host.nativeElement),
        ),
      ],
    });
  }

  /** What had the focus is gone, and nobody has asked for that. */
  private sayWhyNot(): void {
    focusWhenShown(this.host.nativeElement.querySelector('h1'));
    const away = this.shown()?.away;
    if (away) {
      this.announcer.announce(sentenceText(away));
    }
  }

  /** Told by Ionic, however the sheet is closed: what is still being typed counts. */
  public ionViewWillLeave(): void {
    leaveField(this.host.nativeElement);
  }

  protected close(from: EventTarget | null): void {
    void closeSheet(from);
  }
}
