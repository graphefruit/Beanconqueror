import { DestroyRef, effect, inject, Signal, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup } from '@angular/forms';

export type FieldControls<T, K extends keyof T> = {
  [P in K]: FormControl<T[P] | null>;
};
export type FieldsForm<T, K extends keyof T> = FormGroup<FieldControls<T, K>>;
export type FieldValues<T, K extends keyof T> = { [P in K]: T[P] | null };

/**
 * A form for the fields `fields` of `target`, starting from their values.
 * Each value the person changes goes straight into the object `target`
 * returns at that moment; the fields nobody touched stay exactly as stored.
 */
export function mirroredForm<T, K extends keyof T>(
  target: () => T,
  fields: readonly K[],
  destroyRef: DestroyRef,
  start?: T,
): FieldsForm<T, K> {
  const controls = {} as Record<K, FormControl<T[K] | null>>;
  for (const field of fields) {
    const control = new FormControl<T[K] | null>(start?.[field] ?? null);
    control.valueChanges
      .pipe(takeUntilDestroyed(destroyRef))
      .subscribe((value) => {
        target()[field] = value;
      });
    controls[field] = control;
  }
  return new FormGroup(controls as FieldControls<T, K>);
}

/**
 * A mirrored form of the fields of the object `target` gives, which starts
 * again whenever it gives another one, with its values as a signal for what
 * the template derives from them. Needs an injection context.
 */
export function mirroredFields<T, K extends keyof T>(
  target: () => T,
  fields: readonly K[],
): { form: FieldsForm<T, K>; value: Signal<FieldValues<T, K>> } {
  const destroyRef = inject(DestroyRef);
  const form = mirroredForm(target, fields, destroyRef);
  const value = signal(form.getRawValue() as FieldValues<T, K>);
  const update = () => value.set(form.getRawValue() as FieldValues<T, K>);
  effect(() => {
    const object = target();
    form.reset(
      Object.fromEntries(
        fields.map((field) => [field, object[field]]),
      ) as FieldsForm<T, K>['value'],
      { emitEvent: false },
    );
    update();
  });
  form.valueChanges.pipe(takeUntilDestroyed(destroyRef)).subscribe(update);
  return { form, value: value.asReadonly() };
}
