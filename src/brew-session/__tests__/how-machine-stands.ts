import type { MeasureSources } from '../rules/measure-sources';

/** What the sources say of the machine of a brew: 'gone' in it, or 'missing' since before it. */
export function howMachineStands({
  away,
  machineMissing,
}: MeasureSources): 'there' | 'gone' | 'missing' {
  if (!away.includes('machine')) {
    return 'there';
  }
  return machineMissing ? 'missing' : 'gone';
}
