/** What the audit log keeps about an album download. */
export type AlbumDownloadLog = {
  album: string;
  files: number;
  bytes: number;
  zip: string;
  /** "downloading" is when they got the link; storage sends it from there. */
  status: "started" | "downloading" | "failed" | "changed";
  startedAfterSeconds?: number;
  /** In the album, but not in storage. */
  missing?: string[];
};
