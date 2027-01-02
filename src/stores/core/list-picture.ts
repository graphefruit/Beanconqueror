/** The picture of a type: its drawing, and a picture of the app over it. */
export interface TypePicture {
  readonly icon: string;
  readonly image?: string;
}

/** The tile of an entry in a list, as `app-thumb` takes it. */
export interface ListPicture extends TypePicture {
  readonly photo?: string;
}

/**
 * The tile of an entry: its first own photo, and the picture of its type, which
 * `app-thumb` shows where there is no photo or its file is missing.
 */
export function listPicture(
  type: TypePicture,
  entry: { readonly attachments?: readonly string[] },
): ListPicture {
  const photo = entry.attachments?.[0];
  return photo ? { ...type, photo } : type;
}
