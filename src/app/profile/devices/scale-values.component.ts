import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from '@angular/core';

import { IonItem, IonRange, Platform } from '@ionic/angular';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { ChoiceRowComponent } from '../../../components/ui/choice-row/choice-row.component';
import { choiceLabel } from '../../../components/ui/choice-sheet/choice-sheet.component';
import { RangeNameDirective } from '../../../directive/range-name.directive';
import { AppNumberPipe } from '../../../pipes/app-number';
import { DeviceCommands } from '../../../stores/devices/device-commands';
import { DeviceState } from '../../../stores/devices/device-state';
import {
  acaiaModeOptions,
  effectiveAcaiaMode,
} from '../../../stores/settings/acaia-mode-rules';
import {
  acaiaControls,
  sameId,
  ScaleValues,
  scaleValuesPatch,
  setupValues,
} from '../../../stores/settings/scale-role-rules';
import { openChoice } from '../../settings/group/open-choice';
import { SaveOnReleaseDirective } from '../../settings/group/save-on-release.directive';
import { SettingsEditor } from '../../settings/settings-editor';

/**
 * The values of a scale that differ by brand as rows of a list: the pause
 * between two commands, and for an Acaia its connection mode and the
 * heartbeat of an older mode. Without a scale the ones for the first to come.
 */
@Component({
  selector: 'app-scale-values',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AppNumberPipe,
    TranslatePipe,
    ChoiceRowComponent,
    SaveOnReleaseDirective,
    RangeNameDirective,
    IonItem,
    IonRange,
  ],
  template: `
    <ion-item>
      <div class="bq-range-row">
        <ion-range
          [id]="idPrefix() + 'commandDelay'"
          labelPlacement="stacked"
          [label]="'SMART_SCALE_COMMAND_DELAY' | translate"
          [rangeLabel]="'SMART_SCALE_COMMAND_DELAY' | translate"
          rangeUnit="ms"
          [disabled]="scrolling()"
          min="50"
          max="1000"
          step="1"
          snaps="true"
          #commandDelayRange="bqRange"
          [appSaveOnRelease]="values().commandDelay"
          (released)="change({ command_delay: $event })"
        >
          <span slot="end" class="bq-figure" aria-hidden="true"
            >{{ commandDelayRange.shown() | appNumber }}<small> ms</small></span
          >
        </ion-range>
        <p class="bq-state">
          {{ 'SMART_SCALE_COMMAND_DELAY_TOOLTIP' | translate }}
        </p>
      </div>
    </ion-item>
    @if (acaia().mode) {
      <ion-item>
        <app-choice-row
          [controlId]="idPrefix() + 'acaiaConnectionMode'"
          [label]="'SMART_SCALE_ACAIA_CONNECTION_MODE_TITLE' | translate"
          [valueLabel]="modeLabel() | translate"
          [description]="'SMART_SCALE_ACAIA_CONNECTION_MODE_HINT' | translate"
          (opened)="chooseMode()"
        />
      </ion-item>
    }
    @if (acaia().heartbeat) {
      <ion-item>
        <div class="bq-range-row">
          <ion-range
            [id]="idPrefix() + 'acaiaHeartbeat'"
            labelPlacement="stacked"
            [label]="'SMART_SCALE_ACAIA_HEARTBEAT_TIMER' | translate"
            [rangeLabel]="'SMART_SCALE_ACAIA_HEARTBEAT_TIMER' | translate"
            rangeUnit="ms"
            [disabled]="scrolling()"
            min="200"
            max="1000"
            step="1"
            snaps="true"
            #heartbeatRange="bqRange"
            [appSaveOnRelease]="values().acaiaHeartbeat"
            (released)="change({ acaia_heartbeat: $event })"
          >
            <span slot="end" class="bq-figure" aria-hidden="true"
              >{{ heartbeatRange.shown() | appNumber }}<small> ms</small></span
            >
          </ion-range>
          <p class="bq-state">
            {{ 'SMART_SCALE_ACAIA_HEARTBEAT_TIMER_TOOLTIP' | translate }}
          </p>
        </div>
      </ion-item>
    }
  `,
})
export class ScaleValuesComponent {
  /** The scale they belong to, '' while none is set up. */
  public readonly scaleId = input.required<string>();
  /** Sliders take no touch while the page scrolls. */
  public readonly scrolling = input(false);

  private readonly translate = inject(TranslateService);
  private readonly deviceState = inject(DeviceState);
  private readonly devices = inject(DeviceCommands);
  private readonly openChoice = openChoice();
  private readonly editor = new SettingsEditor();
  private readonly isIos = inject(Platform).is('ios');
  private readonly modes = acaiaModeOptions(this.isIos);

  /** The search of the settings finds the controls of a scale by other ids (`scaleSettingTarget`). */
  protected readonly idPrefix = computed(() =>
    this.scaleId() ? 'scale.setup.' : 'scale.',
  );
  protected readonly values = computed(() =>
    setupValues(this.editor.settings(), this.scaleId()),
  );
  protected readonly acaia = computed(() =>
    acaiaControls(this.editor.settings(), this.scaleId()),
  );
  private readonly mode = computed(() =>
    effectiveAcaiaMode(this.values().acaiaMode, this.isIos),
  );
  protected readonly modeLabel = computed(() =>
    choiceLabel(this.modes, this.mode()),
  );

  /** Resolves whether the values were stored. */
  protected change(values: ScaleValues): Promise<boolean> {
    const id = this.scaleId();
    return this.editor.change((current) =>
      scaleValuesPatch(current, id, values),
    );
  }

  /** A connection keeps the mode it began with, so a connected scale connects again. */
  protected async chooseMode(): Promise<void> {
    const id = this.scaleId();
    const current = this.mode();
    const mode = await this.openChoice(
      this.translate.instant('SMART_SCALE_ACAIA_CONNECTION_MODE_TITLE'),
      this.modes,
      current,
    );
    if (
      mode === undefined ||
      mode === current ||
      !(await this.change({ acaia_mode: mode }))
    ) {
      return;
    }
    if (id && sameId(this.deviceState.scale()?.device_id ?? '', id)) {
      await this.devices.disconnectScaleNow(id);
      this.devices.connectScaleNow(id);
    }
  }
}
