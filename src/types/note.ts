export type Locale = "ja" | "en";

export type Note = {
  id: string;
  title: string;
  body: string;
  createdAt: string;
  updatedAt: string;
  isFavorite: boolean;
  locale?: Locale;
  /** Calendar page selected in the Done Notebook, independent of the creation timestamp. */
  doneOn?: string;
  /** The title of a notebook page uses the same protected storage as the entries. */
  doneThemeFor?: string;
};
