import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
} from '@angular/core';

import { IonButton, IonIcon, IonInput } from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  addOutline,
  chevronDownOutline,
  chevronUpOutline,
} from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { IMillBurr } from '../../../interfaces/mill/iMill';
import {
  addedBurrs,
  archivable,
  BurrMill,
  BurrUse,
} from '../../../stores/mills/burr-rules';
import { countKey } from '../../../stores/mills/mill-card-rules';
import { withoutBurr } from '../../../stores/mills/mill-form-rules';

interface BurrRow {
  readonly burr: IMillBurr;
  readonly uuid: string;
  readonly stored: boolean;
  /** Translation key of the label of the name field. */
  readonly nameLabel: string;
  /** Name, and "installed" for the installed burrs. */
  readonly title: string;
  /** The brews made with them. */
  readonly sub: string;
  /** What a screen reader says for the row: name, installed, brews. */
  readonly said: string;
  readonly installed: boolean;
  readonly archivable: boolean;
}

/**
 * The burrs of a grinder in its form: rows in a card that open in place,
 * with name, "Installed now" and archiving; new burrs can be discarded
 * until "Save". Scale and speed are the grinder's. Archived burrs stand in
 * a card below the others. Everything stays a draft of the form.
 */
@Component({
  selector: 'app-mill-burrs',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, IonButton, IonIcon, IonInput],
  styleUrl: './mill-burrs.component.scss',
  template: `
    @if (mill().burrs.length === 0) {
      <p class="bq-lead intro">{{ 'MILL_BURRS_INTRO' | translate }}</p>
    }
    @for (group of groups(); track group.key) {
      @if (group.rows.length > 0) {
        @if (group.key === 'archived') {
          <h3 class="bq-section-title">
            {{
              'MILL_BURRS_ARCHIVED' | translate: { count: group.rows.length }
            }}
          </h3>
        }
        <div class="card" role="list">
          @for (row of group.rows; track row.uuid) {
            <div
              class="burr"
              role="listitem"
              [class.open]="open().has(row.uuid)"
            >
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
                <span class="visually-hidden">{{ row.said }}</span>
                <span class="text" aria-hidden="true">
                  <span class="title">{{ row.title }}</span>
                  <span class="sub">{{ row.sub }}</span>
                </span>
                <ion-icon
                  class="chevron"
                  [name]="
                    open().has(row.uuid)
                      ? 'chevron-up-outline'
                      : 'chevron-down-outline'
                  "
                  aria-hidden="true"
                />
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
                        class="bq-secondary"
                        fill="outline"
                        (click)="discard(row.uuid)"
                        >{{ 'MILL_BURR_DISCARD' | translate }}</ion-button
                      >
                    } @else if (row.archivable) {
                      <ion-button
                        class="bq-secondary"
                        fill="outline"
                        (click)="
                          change(row.uuid, { archived: !row.burr.archived })
                        "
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
        </div>
      }
    }
    <ion-button class="bq-text add" fill="clear" (click)="add()">
      <ion-icon slot="start" name="add-outline" aria-hidden="true" />
      {{ 'MILL_BURR_ADD' | translate }}
    </ion-button>
  `,
})
export class MillBurrsComponent {
  private readonly translate = inject(TranslateService);

  /** The grinder as the form has it. */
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
  /** Uuid of the burrs whose row is open from the start. */
  public readonly opened = input<string | undefined>(undefined);
  public readonly burrsChange = output<IMillBurr[]>();

  protected readonly open = linkedSignal<ReadonlySet<string>>(() => {
    const opened = this.opened();
    return new Set(opened ? [opened] : []);
  });

  protected readonly groups = computed(() => {
    const rows = this.mill().burrs.map((burr) => this.row(burr));
    return [
      { key: 'active', rows: rows.filter((row) => !row.burr.archived) },
      { key: 'archived', rows: rows.filter((row) => row.burr.archived) },
    ];
  });

  public constructor() {
    addIcons({ addOutline, chevronDownOutline, chevronUpOutline });
  }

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
    const t = (key: string, params?: Record<string, unknown>) =>
      this.translate.instant(key, params) as string;
    const brews = countKey(
      'MILL_CARD_SAY_BREWS',
      this.uses().get(uuid)?.brews ?? 0,
    );
    const name = [
      burr.name.trim() || t('MILL_BURR_NAME_NEW'),
      installed ? t('MILL_BURR_INSTALLED') : '',
    ].filter((part) => part !== '');
    const sub = t(brews.key, brews.params);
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
      title: name.join(' · '),
      sub,
      said: [...name, sub].join(', '),
    };
  }
}
