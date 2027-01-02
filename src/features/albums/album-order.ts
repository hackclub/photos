type SortableAlbum = {
  id: string;
  name: string;
  isMember: boolean;
  photoCount: number;
  lastActivityAt: string | null;
  eventDate: string | null;
};

/** Empty albums stay last, even if joined; upload time, not EXIF, is activity. */
export function compareAlbums(a: SortableAlbum, b: SortableAlbum): number {
  return (
    Number(a.photoCount === 0) - Number(b.photoCount === 0) ||
    Number(b.isMember) - Number(a.isMember) ||
    new Date(b.lastActivityAt ?? 0).getTime() -
      new Date(a.lastActivityAt ?? 0).getTime() ||
    new Date(b.eventDate ?? 0).getTime() -
      new Date(a.eventDate ?? 0).getTime() ||
    a.name.localeCompare(b.name) ||
    a.id.localeCompare(b.id)
  );
}
