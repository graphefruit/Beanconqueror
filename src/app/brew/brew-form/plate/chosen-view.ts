import type { ListPicture } from '../../../../stores/core/list-picture';

/** The method or the grinder of a brew as the plate shows it, beside its beans. */
export interface ChosenView {
  /** '' where none is chosen, or where it was deleted. */
  readonly name: string;
  /** The burrs of a grinder that has several. */
  readonly detail?: string;
  readonly picture: ListPicture;
  /** The last choice has brought it along, and nobody has chosen it since. */
  readonly fresh?: boolean;
}
