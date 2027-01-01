import { MILL_ACTION } from '../../../enums/mills/millActions';
import { VESSEL_ACTION } from '../../../enums/vessel/vesselActions';
import { millMenu } from '../../mills/mill-action-rules';
import { millChoices, millLists } from '../../mills/mill-rules';
import { vesselMenu } from '../../vessels/vessel-action-rules';
import {
  vesselChoices,
  vesselOfMethod,
} from '../../vessels/vessel-choice-rules';
import { vesselLists, vesselNamed } from '../../vessels/vessel-rules';
import { archiveLists, isArchived } from '../archive-rules';

/**
 * Stored data from an old backup may hold a damaged `finished`. Grinders,
 * vessels and roasting machines then stay current alike in their list, in
 * the chooser and in the menu, so the entry never disappears.
 */
describe('equipment with a damaged archive flag', () => {
  const DAMAGED: readonly unknown[] = ['true', 1];
  const entry = (name: string, finished: unknown) =>
    ({
      name,
      finished,
      sort_index: 0,
      weight: 0,
      attachments: [],
      config: { uuid: name },
    }) as unknown as {
      name: string;
      finished: boolean;
      sort_index: number;
      weight: number;
      attachments: string[];
      config: { uuid: string };
    };
  const names = (list: readonly { name: string }[]) => list.map((e) => e.name);

  for (const flag of DAMAGED) {
    describe(`finished = ${JSON.stringify(flag)}`, () => {
      const damaged = entry('Damaged', flag);
      const stored = [
        entry('Archived', true),
        damaged,
        entry('Current', false),
      ];

      it('keeps a grinder current in the list, the chooser and the menu', () => {
        expect(names(millLists(stored).open)).toEqual(['Current', 'Damaged']);
        const choices = millChoices(stored, new Map(), (key) => key);
        expect(choices.open.map((c) => c.mill.name)).toContain('Damaged');
        expect(choices.archive.map((c) => c.mill.name)).toEqual(['Archived']);
        const roles = millMenu(damaged, { brews: 0, merge: true })
          .flat()
          .map((e) => e.role);
        expect(roles).toContain(MILL_ACTION.ARCHIVE);
        expect(roles).toContain(MILL_ACTION.MERGE);
        expect(roles).not.toContain(MILL_ACTION.UNARCHIVE);
      });

      it('keeps a vessel current in the list, the chooser and the menu', () => {
        expect(names(vesselLists(stored).open)).toEqual(['Current', 'Damaged']);
        const choices = vesselChoices(stored, [], 'Damaged', new Map(), {
          sort: 'name',
          reversed: false,
        });
        expect(names(choices.all)).toEqual(['Current', 'Damaged']);
        expect(vesselOfMethod(['Damaged'], stored)).toBe('Damaged');
        expect(vesselNamed(stored, 'damaged')).toBe(damaged);
        const roles = vesselMenu(damaged, { brews: 0, merge: true })
          .flat()
          .map((e) => e.role);
        expect(roles).toContain(VESSEL_ACTION.ARCHIVE);
        expect(roles).toContain(VESSEL_ACTION.MERGE);
        expect(roles).not.toContain(VESSEL_ACTION.UNARCHIVE);
      });

      it('keeps a roasting machine current in the list and the chooser', () => {
        // The list of the machines keeps them as the grinders do.
        const lists = archiveLists(stored, isArchived);
        expect(names(lists.open)).toEqual(['Current', 'Damaged']);
        expect(names(lists.archive)).toEqual(['Archived']);
      });
    });
  }
});
