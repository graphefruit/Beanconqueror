/**
 * The accessibility contract of a screen, as pure rules over what the screen shows. Roles and
 * accessible names are the interface between the app and its tests (DEVELOPING.md, "Test API"),
 * so a screen keeps them when its markup changes.
 */

export interface ScreenContract {
  /** The name of the one level-1 heading. */
  heading: string;
  /** Entries of the list on screen, by the name of their heading; each has its options menu. */
  items?: readonly string[];
}

/** What the view on top shows, as `expectScreenContract` collects it. */
export interface ScreenFacts {
  /** The names of the level-1 headings. */
  h1: readonly string[];
  /** Per expected entry: the list items holding its heading and its "More actions for …" buttons. */
  items: readonly { name: string; listItems: number; menus: number }[];
  /** Every chip shown, with its explicit role. */
  chips: readonly { name: string; role: string | null; focusable: boolean }[];
  /** Every element shown with `aria-expanded`, with its role. */
  expandables: readonly { name: string; role: string }[];
}

export function contractViolations(
  facts: ScreenFacts,
  contract: ScreenContract,
): string[] {
  const violations: string[] = [];
  if (facts.h1.length !== 1 || facts.h1[0] !== contract.heading) {
    violations.push(
      `One level-1 heading "${contract.heading}" expected, found ${JSON.stringify(facts.h1)}`,
    );
  }
  for (const name of contract.items ?? []) {
    const item = facts.items.find((entry) => entry.name === name);
    if (item?.listItems !== 1) {
      violations.push(`"${name}" is not one listitem of a list`);
    }
    if (item?.menus !== 1) {
      violations.push(`"${name}" has no button "More actions for ${name}"`);
    }
  }
  for (const chip of facts.chips) {
    // A chip that only shows information has no role; one that does something is a button.
    if (chip.focusable && chip.role !== 'button') {
      violations.push(`Chip "${chip.name}" can be focused but is no button`);
    }
    if (chip.role === 'button' && !chip.focusable) {
      violations.push(`Chip button "${chip.name}" cannot be reached with Tab`);
    }
    if (chip.role !== null && chip.name === '') {
      violations.push(`Chip with role ${chip.role} has no name`);
    }
  }
  for (const expandable of facts.expandables) {
    if (expandable.role !== 'button') {
      violations.push(
        `"${expandable.name}" opens and closes but is a ${expandable.role}, not a button`,
      );
    }
  }
  return violations;
}
