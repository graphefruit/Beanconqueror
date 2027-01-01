import {
  inMilliseconds,
  type ClockTime,
} from '../../../brew-session/rules/timer-status';
import type { StepperNotation } from '../../../components/ui/stepper/stepper-rules';
import type { AppText } from '../../../interfaces/i18n/appText';
import type { DraftValues } from '../../../stores/brews/brew-draft';
import type { FieldOfKind } from '../../../stores/brews/brew-fields';
import {
  readField,
  timeIn,
  type FieldWriting,
} from '../../../stores/brews/field-text-rules';
import { numberText } from '../../../stores/core/number-text';
import { durationShown } from '../../../stores/core/value-text';

/** A whole number of them, so that what is typed behind the seconds is not rounded away. */
export function clockTimeOf(milliseconds: number): ClockTime {
  return {
    seconds: Math.floor(milliseconds / 1000),
    milliseconds: milliseconds % 1000,
  };
}

/** Milliseconds as the field of a mark has its time, "0:06" or "0:06.4", also as it is typed. */
export function markNotation(
  field: FieldOfKind<'time'>,
  writing: FieldWriting,
  text: AppText,
): StepperNotation {
  const { language, msDigits } = writing;
  return {
    show: (value) => {
      const { seconds, milliseconds } = clockTimeOf(value);
      return durationShown(seconds, milliseconds, msDigits, language) ?? '0:00';
    },
    say: (value) =>
      `${numberText(value / 1000, language, { max: msDigits })} ${text('SETTINGS_STEPPER.UNIT_SECONDS')}`,
    read: (typed) => {
      const content = readField(field, typed, writing);
      return content === 'emptied'
        ? undefined
        : inMilliseconds(timeIn(field, content as DraftValues));
    },
  };
}
