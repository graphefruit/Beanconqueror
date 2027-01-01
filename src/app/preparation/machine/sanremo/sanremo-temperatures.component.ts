import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  signal,
  untracked,
  type OnInit,
} from '@angular/core';

import { IonContent } from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { SheetEdgeComponent } from '../../../../components/ui/sheet-edge/sheet-edge.component';
import { SheetHeadComponent } from '../../../../components/ui/sheet-head/sheet-head.component';
import { closeSheet } from '../../../../components/ui/sheet/open-sheet';
import { focusWhenShown } from '../../../../services/a11y/focus-when-shown';
import { appLanguage, appText } from '../../../../services/i18n/app-language';
import type { SanremoSetpoints } from '../../../../stores/sanremo/sanremo-machine-rules';
import {
  SanremoMachines,
  type SanremoMachine,
} from '../../../../stores/sanremo/sanremo-machines.service';
import {
  SanremoTempSheetComponent,
  type SanremoSetpointWrite,
} from './sanremo-temp-sheet.component';
import {
  actualTexts,
  readSetpoints,
  sendSetpoint,
  temperatureRows,
} from './sanremo-temperatures';

/**
 * "Temperatures and steam" as a sheet of its own, for whoever comes from elsewhere than the page
 * of the machine. It asks the machine itself, and holds it for as long as it is open.
 */
@Component({
  selector: 'app-sanremo-temperatures',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    IonContent,
    SanremoTempSheetComponent,
    SheetEdgeComponent,
    SheetHeadComponent,
    TranslatePipe,
  ],
  template: `
    @if (values(); as values) {
      <app-sanremo-temp-sheet
        [rows]="rows()"
        [values]="values"
        [write]="write"
      />
    } @else {
      <app-sheet-head
        [title]="'SANREMO_MACHINE_TEMPERATURES' | translate"
        (closed)="close($event)"
      />
      <ion-content>
        <app-sheet-edge />
        <p role="status">
          {{
            (isAway() ? 'SANREMO_MACHINE_AWAY' : 'SANREMO_MACHINE_READING')
              | translate
          }}
        </p>
      </ion-content>
    }
  `,
  styles: `
    app-sanremo-temp-sheet {
      display: contents;
    }

    ion-content {
      --padding-bottom: calc(var(--bq-space-6) + var(--bq-sheet-inset));
    }

    p {
      margin: 0;
      padding: var(--bq-space-3) var(--bq-gutter);
    }
  `,
})
export class SanremoTemperaturesComponent implements OnInit {
  /** The uuid of the method that has the machine. */
  public readonly method = input.required<string>();
  /** Asked before each value is sent: not while a shot runs. */
  public readonly mayWrite = input<() => boolean>(() => true);

  private readonly machines = inject(SanremoMachines);
  private readonly destroyRef = inject(DestroyRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly text = appText();
  private readonly language = appLanguage();

  private readonly machine = signal<SanremoMachine | undefined>(undefined);
  protected readonly isAway = signal(false);
  /** Those that the machine gave; one that it refuses has no row. */
  protected readonly values = signal<Partial<SanremoSetpoints> | undefined>(
    undefined,
  );
  protected readonly rows = computed(() => {
    const machine = this.machine();
    const words = { text: this.text, language: this.language() };
    return temperatureRows(
      actualTexts(machine?.telemetry(), machine?.youmod(), words),
      words,
    ).filter(({ key }) => this.values()?.[key] !== undefined);
  });

  constructor() {
    // The title that had the focus goes as the values come.
    afterRenderEffect(() => {
      if (this.values()) {
        untracked(() =>
          focusWhenShown(this.host.nativeElement.querySelector('h1')),
        );
      }
    });
  }

  public ngOnInit(): void {
    void this.read();
  }

  private async read(): Promise<void> {
    // Given back with this sheet.
    const machine = this.machines.use(this.method(), this.destroyRef);
    if (!machine) {
      this.isAway.set(true);
      return;
    }
    this.machine.set(machine);
    const { reach, values } = await readSetpoints(machine.device);
    if (reach === 'read') {
      this.values.set(values);
    } else {
      this.isAway.set(true);
    }
  }

  protected readonly write: SanremoSetpointWrite = (key, value) => {
    const machine = this.machine();
    // Several are sent in turn, also while a brew begins and this closes.
    const mayWrite = this.mayWrite()() && !this.destroyRef.destroyed;
    return machine && mayWrite
      ? sendSetpoint(machine.device, key, value)
      : Promise.reject(new Error('Nothing is sent to the machine now'));
  };

  protected close(from: EventTarget | null): void {
    void closeSheet(from);
  }
}
