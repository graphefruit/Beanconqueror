import {
  computed,
  DestroyRef,
  inject,
  Injectable,
  linkedSignal,
  signal,
} from '@angular/core';

import type { DraftField } from '../../../stores/brews/brew-draft';
import type { BrewFieldKey } from '../../../stores/brews/brew-fields';
import { BrewEntryState } from './brew-entry-state';
import { RefractometerReader } from './refractometer-reader';
import {
  remarkedField,
  type Remark,
  type Remarks,
  type ToolAnswer,
  type ToolAnswers,
} from './tool-answers';

/** For so long a field says what the scale shows where there was nothing to take. */
const SAYS_SO_MS = 4000;

/** What has come of the tools of the fields, for the fields to say it. */
@Injectable()
export class FieldAnswers {
  private readonly brew = inject(BrewEntryState);
  private readonly refractometer = inject(RefractometerReader);
  private readonly last = signal<ToolAnswer | undefined>(undefined);
  /** Of one brew: the next one begins without. */
  private readonly remarks = linkedSignal<string, Remarks>({
    source: () => this.brew.entry().uuid,
    computation: () => ({}),
  });
  private taken = 0;
  private pause: number | undefined;

  public readonly now = computed<ToolAnswers>(() => ({
    last: this.last(),
    remarks: this.remarks(),
    isReading: this.refractometer.isReading(),
  }));

  constructor() {
    inject(DestroyRef).onDestroy(() => window.clearTimeout(this.pause));
  }

  /** A value has come, also the same one again. */
  public hasTaken(field: DraftField, bean?: number): void {
    this.answer({ field, bean, taken: ++this.taken });
  }

  /** There was nothing to take; `shows` is what the scale does. */
  public hasNothing(field: DraftField, shows: string, bean?: number): void {
    this.answer({ field, bean, shows });
    this.pause = window.setTimeout(() => this.last.set(undefined), SAYS_SO_MS);
  }

  /** In the place of the one that was there; undefined for none. */
  public remark(
    field: BrewFieldKey,
    remark: Remark | undefined,
    bean?: number,
  ): void {
    const at = remarkedField(field, bean);
    this.remarks.update((before) => ({ ...before, [at]: remark }));
  }

  private answer(answer: ToolAnswer): void {
    window.clearTimeout(this.pause);
    this.last.set(answer);
  }
}
