export type AlbumDownloadLog = {
  album: string;
  files: number;
  bytes: number;
  zip: string;
  status: "started" | "downloading" | "failed" | "changed";
  startedAfterSeconds?: number;
  missing?: string[];
};
