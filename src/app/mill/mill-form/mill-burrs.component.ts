import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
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
  readonly headId: string;
  readonly stored: boolean;
  /** Translation key of the label of the name field. */
  readonly nameLabel: string;
  /** The name, or "unnamed". */
  readonly name: string;
  /** "installed", "new": each kept whole with its dot at a line break. */
  readonly tags: readonly string[];
  /** The brews made with them. */
  readonly sub: string;
  /** What a screen reader says for the row: name, installed, brews. */
  readonly said: string;
  readonly installed: boolean;
  readonly archivable: boolean;
  readonly discardable: boolean;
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
        <div class="bq-card card" role="list">
          @for (row of group.rows; track row.uuid) {
            <div
              class="burr"
              role="listitem"
              [class.open]="open().has(row.uuid)"
            >
              <button
                type="button"
                class="head"
                [id]="row.headId"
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
                  <span class="title">
                    <span>{{ row.name }}</span>
                    @for (tag of row.tags; track tag) {
                      &ngsp;<span class="tag">· {{ tag }}</span>
                    }
                  </span>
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
                  <div class="bq-field-group">
                    <span class="bq-field-label" [id]="row.headId + '-name'">{{
                      row.nameLabel | translate
                    }}</span>
                    <ion-input
                      class="bq-field"
                      [attr.aria-labelledby]="row.headId + '-name'"
                      [placeholder]="'MILL_BURR_NAME_PLACEHOLDER' | translate"
                      [value]="row.burr.name"
                      [errorText]="'NAME_REQUIRED' | translate"
                      required
                      (ionInput)="
                        change(row.uuid, { name: $event.detail.value ?? '' })
                      "
                    />
                  </div>
                  <div class="bq-btnline">
                    @if (!row.installed && !row.burr.archived) {
                      <ion-button
                        class="bq-secondary"
                        fill="outline"
                        (click)="install(row.uuid)"
                        >{{ 'MILL_BURR_INSTALL_NOW' | translate }}</ion-button
                      >
                    }
                    @if (row.discardable) {
                      <ion-button
                        class="bq-secondary"
                        fill="outline"
                        (click)="discard(row.uuid)"
                        >{{ 'MILL_BURR_DISCARD' | translate }}</ion-button
                      >
                    } @else if (row.stored && row.archivable) {
                      <ion-button
                        class="bq-secondary"
                        fill="outline"
                        (click)="archive(row.uuid, !row.burr.archived)"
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
    <button type="button" class="add" [id]="addId" (click)="add()">
      <ion-icon name="add-outline" aria-hidden="true" />
      <span>{{ 'MILL_BURR_ADD' | translate }}</span>
    </button>
  `,
})
export class MillBurrsComponent {
  private readonly translate = inject(TranslateService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  protected readonly addId = 'mill-burr-add';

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

  /** The focus goes to the row shown before, as the pressed button is gone. */
  protected discard(uuid: string): void {
    const rest = withoutBurr(this.mill().burrs, uuid, this.storedIds());
    const kept = new Set(rest.map((burr) => burr.config.uuid));
    const shown = this.groups().flatMap((group) =>
      group.rows.map((row) => row.uuid),
    );
    const next =
      shown
        .slice(0, shown.indexOf(uuid))
        .reverse()
        .find((one) => kept.has(one)) ?? shown.find((one) => kept.has(one));
    this.burrsChange.emit(rest);
    this.focusLater(next ? this.headId(next) : this.addId);
  }

  /** The row moves to its other card closed, and keeps the focus there. */
  protected archive(uuid: string, archived: boolean): void {
    this.open.update(
      (open) => new Set([...open].filter((one) => one !== uuid)),
    );
    this.change(uuid, { archived });
    this.focusLater(this.headId(uuid));
  }

  protected install(uuid: string): void {
    this.change(uuid, { installed_at: Math.floor(Date.now() / 1000) });
    this.focusLater(this.headId(uuid));
  }

  protected change(uuid: string, fields: Partial<IMillBurr>): void {
    this.burrsChange.emit(
      this.mill().burrs.map((burr) =>
        burr.config.uuid === uuid ? { ...burr, ...fields } : burr,
      ),
    );
  }

  private headId(uuid: string): string {
    return `mill-burr-${uuid}`;
  }

  private focusLater(id: string): void {
    afterNextRender(
      () =>
        this.host.nativeElement
          .querySelector<HTMLElement>(`#${CSS.escape(id)}`)
          ?.focus(),
      { injector: this.injector },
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
      this.translate.getCurrentLang() ?? 'en',
    );
    const name = burr.name.trim() || t('MILL_BURR_UNNAMED');
    const tags = [
      installed ? t('MILL_BURR_INSTALLED') : '',
      stored ? '' : t('MILL_BURR_NEW'),
    ].filter((tag) => tag !== '');
    const sub = t(brews.key, brews.params);
    return {
      burr,
      uuid,
      headId: this.headId(uuid),
      stored,
      installed,
      archivable: archivable(this.mill(), uuid),
      // Discarding the new base burrs would discard the new ones with them.
      discardable: !stored && !(base && this.mill().burrs.length > 1),
      nameLabel:
        !stored && base && this.hasBrews() ? 'MILL_BURR_NAME_OLD' : 'NAME',
      name,
      tags,
      sub,
      said: [name, ...tags, sub].join(', '),
    };
  }
}
