/** The picture of a type: its drawing, and a picture of the app over it. */
export interface TypePicture {
  readonly icon: string;
  readonly image?: string;
}

/** The tile of an entry in a list (V5 T10), as `app-thumb` takes it. */
export interface ListPicture extends TypePicture {
  readonly photo?: string;
}

/**
 * The tile of an entry: its first own photo, else the picture of its type.
 * With a photo the picture of the type is left out, as it would only load
 * beneath it.
 */
export function listPicture(
  type: TypePicture,
  entry: { readonly attachments?: readonly string[] },
): ListPicture {
  const photo = entry.attachments?.[0];
  return photo ? { icon: type.icon, photo } : type;
}
