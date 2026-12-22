/**
 * The views of a list card beyond the stored card switches, which stay the
 * values of the standard view (`visible_list_view_parameters`,
 * `bean_visible_list_view_parameters`), so older versions keep reading them.
 * Each part is optional: a missing part means "as delivered".
 */
export interface ICardView<K extends string = string> {
  /** The values of the compact view, each also one of the standard view. */
  compact?: K[];
  /** The values only the detailed view adds to the standard view. */
  detailed?: K[];
  /** The order of the values on the card. */
  order?: K[];
}
