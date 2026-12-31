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

import { toggled, without } from '../../../components/ui/list-row/open-cards';
import { IMillBurr } from '../../../interfaces/mill/iMill';
import { UIToast } from '../../../services/uiToast';
import { countKey } from '../../../stores/core/count-key';
import {
  activeBurrs,
  addedBurrs,
  archivable,
  BurrMill,
  BurrUse,
  installedBurr,
  keepingInstalled,
  withInstalled,
} from '../../../stores/mills/burr-rules';
import { withoutBurr } from '../../../stores/mills/mill-form-rules';
import { openChoice } from '../../settings/group/open-choice';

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
  /** On new burrs that are not in yet: which ones stay in. */
  readonly stays: string;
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
                      (ionInput)="rename(row.uuid, $event.detail.value ?? '')"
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
                        (click)="
                          row.burr.archived
                            ? restore(row.uuid)
                            : archive(row.uuid)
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
                  @if (row.stays) {
                    <p class="sub stays">{{ row.stays }}</p>
                  }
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
  private readonly toast = inject(UIToast);
  private readonly choose = openChoice();

  protected readonly addId = 'mill-burr-add';

  /** The grinder as the form has it. */
  public readonly mill = input.required<
    BurrMill & { readonly burrs: readonly IMillBurr[] }
  >();
  /** Uuids of the burrs stored so far; the others are new. */
  public readonly storedIds = input.required<ReadonlySet<string>>();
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

  /** The burrs new brews get. */
  private readonly installed = computed(() => installedBurr(this.mill()));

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
    this.open.update((open) => toggled(open, uuid));
  }

  protected add(): void {
    const mill = this.mill();
    const burrs = addedBurrs(mill, {
      uuid: crypto.randomUUID(),
      name: '',
      now: this.now(),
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

  /**
   * Archives burrs. In place of the installed ones the last ones left are
   * installed; of several the user says which, else nothing is archived.
   */
  protected async archive(uuid: string): Promise<void> {
    if (this.installed()?.config.uuid !== uuid) {
      this.moved(uuid, this.changed(uuid, { archived: true }));
      return;
    }
    const left = activeBurrs(this.mill()).filter(
      (burr) => burr.config.uuid !== uuid,
    );
    const next =
      left.length > 1
        ? await this.choose(
            this.t('MILL_BURR_WHICH_INSTALLED'),
            left.map((burr) => ({
              value: burr.config.uuid,
              label: this.nameOf(burr),
            })),
            undefined,
          )
        : left[0]?.config.uuid;
    if (next === undefined) {
      return;
    }
    this.moved(
      uuid,
      withInstalled(this.changed(uuid, { archived: true }), next, this.now()),
    );
    if (left.length === 1) {
      void this.toast.showInfoToast(
        this.t('MILL_BURR_NOW_INSTALLED', { name: this.nameOf(left[0]) }),
        false,
      );
    }
  }

  protected restore(uuid: string): void {
    this.moved(
      uuid,
      keepingInstalled(
        this.mill(),
        this.changed(uuid, { archived: false }),
        this.now(),
      ),
    );
  }

  /** The row moves to its other card closed, and keeps the focus there. */
  private moved(uuid: string, burrs: IMillBurr[]): void {
    this.open.update((open) => without(open, uuid));
    this.burrsChange.emit(burrs);
    this.focusLater(this.headId(uuid));
  }

  protected install(uuid: string): void {
    this.burrsChange.emit(withInstalled(this.mill().burrs, uuid, this.now()));
    this.focusLater(this.headId(uuid));
  }

  protected rename(uuid: string, name: string): void {
    this.burrsChange.emit(this.changed(uuid, { name }));
  }

  private changed(uuid: string, fields: Partial<IMillBurr>): IMillBurr[] {
    return this.mill().burrs.map((burr) =>
      burr.config.uuid === uuid ? { ...burr, ...fields } : burr,
    );
  }

  private now(): number {
    return Math.floor(Date.now() / 1000);
  }

  private t(key: string, params?: Record<string, unknown>): string {
    return this.translate.instant(key, params) as string;
  }

  private nameOf(burr: Pick<IMillBurr, 'name'>): string {
    return burr.name?.trim() || this.t('MILL_BURR_UNNAMED');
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
    const inMill = this.installed();
    const installed = uuid === inMill?.config.uuid;
    const brews = countKey(
      'MILL_CARD_SAY_BREWS',
      this.uses().get(uuid)?.brews ?? 0,
      this.translate.getCurrentLang() ?? 'en',
    );
    const name = this.nameOf(burr);
    const tags = [
      installed ? this.t('MILL_BURR_INSTALLED') : '',
      stored ? '' : this.t('MILL_BURR_NEW'),
    ].filter((tag) => tag !== '');
    const sub = this.t(brews.key, brews.params);
    return {
      burr,
      uuid,
      headId: this.headId(uuid),
      stored,
      installed,
      stays:
        !stored && !installed && inMill
          ? this.t('MILL_BURR_STAYS_INSTALLED', { name: this.nameOf(inMill) })
          : '',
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
