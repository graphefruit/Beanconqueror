import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
} from '@angular/core';

import { IonButton, IonInput } from '@ionic/angular';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { StepperComponent } from '../../../components/ui/stepper/stepper.component';
import {
  IGrindScale,
  IMillBurr,
  ISpeedRange,
} from '../../../interfaces/mill/iMill';
import {
  addedBurrs,
  archivable,
  BurrMill,
  BurrUse,
} from '../../../stores/mills/burr-rules';
import { countKey } from '../../../stores/mills/mill-card-rules';
import {
  DEFAULT_SPEED,
  scaleSummary,
  withoutBurr,
} from '../../../stores/mills/mill-form-rules';
import { announceStep } from '../../settings/group/open-choice';
import { MillScaleComponent } from './mill-scale.component';

interface BurrRow {
  readonly burr: IMillBurr;
  readonly uuid: string;
  readonly stored: boolean;
  /** Translation key of the label of the name field. */
  readonly nameLabel: string;
  /** What the row says closed: name, installed, scale, brews. */
  readonly summary: string;
  readonly installed: boolean;
  readonly archivable: boolean;
}

/**
 * The burrs of a grinder in its form: rows that open in place,
 * with name, scale, speed range (while speed is on), "Installed now" and
 * archiving; new burrs can be discarded until "Save". Archived burrs stand
 * below the others. Everything stays a draft of the form.
 */
@Component({
  selector: 'app-mill-burrs',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    IonButton,
    IonInput,
    StepperComponent,
    MillScaleComponent,
  ],
  styleUrl: './mill-burrs.component.scss',
  template: `
    <p class="note">{{ 'MILL_BURRS_INTRO' | translate }}</p>
    @for (group of groups(); track group.key) {
      @if (group.key === 'archived' && group.rows.length > 0) {
        <h3 class="archived">
          {{ 'MILL_BURRS_ARCHIVED' | translate: { count: group.rows.length } }}
        </h3>
      }
      @for (row of group.rows; track row.uuid) {
        <div class="burr">
          <button
            type="button"
            class="head"
            [id]="'mill-burr-' + row.uuid"
            [attr.aria-expanded]="open().has(row.uuid)"
            (click)="toggle(row.uuid)"
          >
            <span
              class="dot"
              [class.filled]="row.installed"
              aria-hidden="true"
            ></span>
            <span class="text">{{ row.summary }}</span>
          </button>
          @if (open().has(row.uuid)) {
            <div class="body">
              <ion-input
                label-placement="stacked"
                [label]="(row.nameLabel | translate) + '*'"
                [value]="row.burr.name"
                [errorText]="'NAME_REQUIRED' | translate"
                required
                (ionInput)="
                  change(row.uuid, { name: $event.detail.value ?? '' })
                "
              />
              <app-mill-scale
                [scale]="row.burr.grind_scale"
                [dialLabel]="row.burr.name"
                (scaleChange)="scaleChanged(row.uuid, $event)"
              />
              @if (speedOn()) {
                @let range = row.burr.speed_range ?? defaultSpeed;
                <div class="bq-stepper-row">
                  <span class="bq-stepper-label">{{
                    'MILL_SPEED_FROM' | translate
                  }}</span>
                  <app-stepper
                    [label]="'MILL_SPEED_FROM' | translate"
                    [value]="range.min"
                    [min]="0"
                    [max]="range.max"
                    [step]="range.step"
                    [unit]="'MILL_SPEED_UNIT' | translate"
                    [unitName]="'MILL_SPEED_UNIT_SAY' | translate"
                    (valueChange)="speedChanged(row.uuid, range, 'min', $event)"
                    (announce)="announce($event)"
                  />
                </div>
                <div class="bq-stepper-row">
                  <span class="bq-stepper-label">{{
                    'MILL_SPEED_TO' | translate
                  }}</span>
                  <app-stepper
                    [label]="'MILL_SPEED_TO' | translate"
                    [value]="range.max"
                    [min]="range.min"
                    [max]="5000"
                    [step]="range.step"
                    [unit]="'MILL_SPEED_UNIT' | translate"
                    [unitName]="'MILL_SPEED_UNIT_SAY' | translate"
                    (valueChange)="speedChanged(row.uuid, range, 'max', $event)"
                    (announce)="announce($event)"
                  />
                </div>
              }
              <div class="bq-btnline">
                @if (!row.installed && !row.burr.archived) {
                  <ion-button
                    class="bq-secondary"
                    fill="outline"
                    (click)="install(row.uuid)"
                    >{{ 'MILL_BURR_INSTALL_NOW' | translate }}</ion-button
                  >
                }
                @if (!row.stored) {
                  <ion-button
                    class="bq-text"
                    fill="clear"
                    (click)="discard(row.uuid)"
                    >{{ 'MILL_BURR_DISCARD' | translate }}</ion-button
                  >
                } @else if (row.archivable) {
                  <ion-button
                    class="bq-text"
                    fill="clear"
                    (click)="change(row.uuid, { archived: !row.burr.archived })"
                    >{{
                      (row.burr.archived
                        ? 'MILL_UNARCHIVE'
                        : 'MILL_BURR_ARCHIVE'
                      ) | translate
                    }}</ion-button
                  >
                }
              </div>
            </div>
          }
        </div>
      }
    }
    <ion-button class="bq-text add" fill="clear" (click)="add()">{{
      'MILL_BURR_ADD' | translate
    }}</ion-button>
  `,
})
export class MillBurrsComponent {
  private readonly translate = inject(TranslateService);
  protected readonly announce = announceStep();

  /** The grinder as the form has it, for the scale and speed new burrs copy. */
  public readonly mill = input.required<
    BurrMill & { readonly burrs: readonly IMillBurr[] }
  >();
  /** Uuids of the burrs stored so far; the others are new. */
  public readonly storedIds = input.required<ReadonlySet<string>>();
  /** Uuid of the burrs new brews get. */
  public readonly installed = input<string | undefined>(undefined);
  /** Brews per burr uuid. */
  public readonly uses = input<ReadonlyMap<string, BurrUse>>(new Map());
  /** Whether the grinder has brews: its first burrs then get two names. */
  public readonly hasBrews = input(false);
  public readonly speedOn = input(false);
  /** Uuid of the burrs whose row is open from the start. */
  public readonly opened = input<string | undefined>(undefined);
  public readonly burrsChange = output<IMillBurr[]>();

  protected readonly defaultSpeed = DEFAULT_SPEED;
  protected readonly open = linkedSignal<ReadonlySet<string>>(() => {
    const opened = this.opened();
    return new Set(opened ? [opened] : []);
  });
  private readonly language = this.translate.getCurrentLang() ?? 'en';

  protected readonly groups = computed(() => {
    const rows = this.mill().burrs.map((burr) => this.row(burr));
    return [
      { key: 'active', rows: rows.filter((row) => !row.burr.archived) },
      { key: 'archived', rows: rows.filter((row) => row.burr.archived) },
    ];
  });

  protected toggle(uuid: string): void {
    this.open.update((open) => {
      const next = new Set(open);
      if (!next.delete(uuid)) {
        next.add(uuid);
      }
      return next;
    });
  }

  protected add(): void {
    const mill = this.mill();
    const burrs = addedBurrs(mill, {
      uuid: crypto.randomUUID(),
      name: '',
      now: Math.floor(Date.now() / 1000),
      baseName: this.translate.instant('MILL_BURR_BASE_NAME') as string,
      hasBrews: this.hasBrews(),
    });
    const known = new Set(mill.burrs.map((burr) => burr.config.uuid));
    this.open.update(
      (open) =>
        new Set([
          ...open,
          ...burrs
            .map((burr) => burr.config.uuid)
            .filter((uuid) => !known.has(uuid)),
        ]),
    );
    this.burrsChange.emit(burrs);
  }

  protected discard(uuid: string): void {
    this.burrsChange.emit(
      withoutBurr(this.mill().burrs, uuid, this.storedIds()),
    );
  }

  protected install(uuid: string): void {
    this.change(uuid, { installed_at: Math.floor(Date.now() / 1000) });
  }

  protected scaleChanged(uuid: string, grind_scale: IGrindScale): void {
    this.change(uuid, { grind_scale });
  }

  protected speedChanged(
    uuid: string,
    range: ISpeedRange,
    key: 'min' | 'max',
    value: number | null,
  ): void {
    if (value !== null) {
      this.change(uuid, { speed_range: { ...range, [key]: value } });
    }
  }

  protected change(uuid: string, fields: Partial<IMillBurr>): void {
    this.burrsChange.emit(
      this.mill().burrs.map((burr) =>
        burr.config.uuid === uuid ? { ...burr, ...fields } : burr,
      ),
    );
  }

  private row(burr: IMillBurr): BurrRow {
    const uuid = burr.config.uuid;
    const stored = this.storedIds().has(uuid);
    const base = uuid === this.mill().config.uuid;
    const installed = uuid === this.installed();
    const scale = scaleSummary(burr.grind_scale, this.language);
    const brews = countKey(
      'MILL_CARD_SAY_BREWS',
      this.uses().get(uuid)?.brews ?? 0,
    );
    const t = (key: string, params?: Record<string, unknown>) =>
      this.translate.instant(key, params) as string;
    return {
      burr,
      uuid,
      stored,
      installed,
      archivable: archivable(this.mill(), uuid),
      nameLabel: stored
        ? 'NAME'
        : base
          ? 'MILL_BURR_NAME_OLD'
          : 'MILL_BURR_NAME_NEW',
      summary: [
        burr.name.trim() || t('MILL_BURR_NAME_NEW'),
        installed ? t('MILL_BURR_INSTALLED') : '',
        t(scale.key, scale.params),
        t(brews.key, brews.params),
      ]
        .filter((part) => part !== '')
        .join(', '),
    };
  }
}
