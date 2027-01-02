"use client";
import { track } from "@vercel/analytics";
import { useRouter } from "next/navigation";
import type React from "react";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  checkDuplicateUploads,
  getPresignedUrl,
} from "@/features/uploads/actions";
import {
  ALLOWED_VIDEO_TYPES,
  convertHeicToJpeg,
  extractMetadata,
  generateVideoPoster,
  getAdaptiveUploadLimits,
  InvalidImageFileError,
  inspectImageUpload,
  isCancelledError,
  isOnline,
  isRetryableError,
  isSupportedUploadType,
  looksLikeHeic,
  MAX_CONCURRENT_PROCESSING,
  MAX_CONCURRENT_UPLOADS,
  MAX_IMAGE_SIZE,
  MAX_VIDEO_SIZE,
  serverError,
  UploadError,
  type UploadFile,
  uploadMultipartToS3,
  uploadToPresignedUrl,
  withInferredType,
  withRetry,
} from "@/features/uploads/lib/client-upload";
import { dispatchPhotosUploaded } from "@/features/uploads/lib/upload-events";
import { logger } from "@/lib/client-logger";
import type { ExifData } from "@/server/media/exif";

interface UploadContextType {
  files: UploadFile[];
  addFiles: (
    files: File[],
    eventId: string,
    options?: { eventSlug?: string },
  ) => void;
  /** Remove a row; aborts it if it is still running. */
  removeFile: (id: string) => void;
  /** Cancel every running or waiting upload. */
  cancelUpload: () => void;
  /** Cancel one running or waiting upload. */
  cancelFile: (id: string) => void;
  retryFile: (id: string) => void;
  retryAll: () => void;
  isUploading: boolean;
  isMinimized: boolean;
  setIsMinimized: (minimized: boolean) => void;
  /** Drops finished rows (done, duplicate, failed, cancelled). */
  clearCompleted: () => void;
  error: string | null;
  setError: (error: string | null) => void;
  uploadSpeed: number;
  timeRemaining: number | null;
  online: boolean;
  /**
   * How far a file is, 0 to 1. Not React state: it changes hundreds of times a
   * second in a big upload, so whoever draws it reads it once a frame.
   */
  progressOf: (id: string) => number;
}
const UploadContext = createContext<UploadContextType | null>(null);
/** Parallel-safe replacement for the finalizeUpload Server Action (see route). */
async function finalizeOnServer(
  mediaId: string,
  eventId: string,
  data: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<{
  success: boolean;
  error?: string;
  item?: Parameters<typeof dispatchPhotosUploaded>[0]["item"];
}> {
  const response = await fetch("/api/upload/finalize", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ mediaId, eventId, data }),
    signal,
  });
  if (response.status >= 500 || response.status === 429) {
    throw new UploadError(`Failed to finalize upload (${response.status})`, {
      retryable: true,
      status: response.status,
    });
  }
  return await response.json();
}

const INITIAL_LIVE_CONCURRENCY = 10;
const MIN_LIVE_CONCURRENCY = 3;
const MAX_LIVE_CONCURRENCY = 40;
const UPLOAD_CONCURRENCY_STAGES = [3, 6, 10, 14, 18, 24, 32, 40] as const;
const STAGE_SPEEDS = [0, 2, 5, 9, 14, 22, 36, 55].map(
  (mbps) => mbps * 1024 * 1024,
);
const MIN_EFFICIENT_BYTES_PER_UPLOAD = 1.25 * 1024 * 1024;
const SLOW_UPLOAD_BYTES_PER_SECOND = 1.5 * 1024 * 1024;
const PROCESSING_FAST_MS = 6000;
const PROCESSING_SLOW_MS = 18000;
const MULTIPART_THRESHOLD = 100 * 1024 * 1024;
const DUPLICATE_CHECK_CHUNK = 2000;
const MAX_HEIC_CONVERSIONS = 1;

type Prepared = {
  file: File;
  metadata: {
    exifData: ExifData | null;
    width: number | null;
    height: number | null;
    takenAt: Date | null;
  };
  poster: Blob | null;
};

const isActive = (f: UploadFile) =>
  f.status === "uploading" || f.status === "processing";
const isWaiting = (f: UploadFile) => f.status === "pending";
const isRunnable = (f: UploadFile) => isActive(f) || isWaiting(f);

/** Tiny counting semaphore so a big HEIC import doesn't decode 40 at once. */
function createLimiter(max: number) {
  let running = 0;
  const queue: (() => void)[] = [];
  return async function run<T>(task: () => Promise<T>): Promise<T> {
    if (running >= max) {
      await new Promise<void>((resolve) => queue.push(resolve));
    }
    running += 1;
    try {
      return await task();
    } finally {
      running -= 1;
      queue.shift()?.();
    }
  };
}

function readableError(error: unknown) {
  if (error instanceof UploadError) return error.message;
  if (!isOnline()) return "No internet";
  return "Didn't go through";
}

export function useUpload() {
  const context = useContext(UploadContext);
  if (!context) {
    throw new Error("useUpload must be used within an UploadProvider");
  }
  return context;
}
export function UploadProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [files, setFiles] = useState<UploadFile[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [isMinimized, setIsMinimized] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [uploadSpeed, setUploadSpeed] = useState(0);
  const [timeRemaining, setTimeRemaining] = useState<number | null>(null);
  const [online, setOnline] = useState(true);
  const lastBytesLoadedRef = useRef<number>(0);
  const lastTimeRef = useRef<number>(Date.now());
  const smoothedSpeedRef = useRef<number>(0);
  const filesRef = useRef(files);
  const activeBatchIdRef = useRef<string | null>(null);
  const liveUploadLimitRef = useRef(INITIAL_LIVE_CONCURRENCY);
  const liveProcessingLimitRef = useRef(INITIAL_LIVE_CONCURRENCY);
  const lastConcurrencyChangeRef = useRef<number>(0);
  const stableFastSamplesRef = useRef(0);
  const processingDurationRef = useRef(0);
  /** Rows waiting on the once-per-batch duplicate check. */
  const heldRef = useRef(new Set<string>());
  /** Converted/extracted data, kept so a retry never redoes the heavy work. */
  const preparedRef = useRef(new Map<string, Prepared>());
  const progressRef = useRef(new Map<string, number>());
  const progressOf = useCallback(
    (id: string) => progressRef.current.get(id) ?? 0,
    [],
  );
  const successSinceRefreshRef = useRef(false);
  const heicLimiterRef = useRef(createLimiter(MAX_HEIC_CONVERSIONS));
  useEffect(() => {
    filesRef.current = files;
  }, [files]);
  useEffect(() => {
    return () => {
      filesRef.current.forEach((f) => {
        if (f.preview) URL.revokeObjectURL(f.preview);
      });
    };
  }, []);
  useEffect(() => {
    setOnline(isOnline());
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    return () => {
      window.removeEventListener("online", up);
      window.removeEventListener("offline", down);
    };
  }, []);

  const patchFile = useCallback((id: string, patch: Partial<UploadFile>) => {
    setFiles((prev) =>
      prev.map((f) => {
        if (f.id !== id) return f;
        if (patch.preview !== undefined && f.preview !== patch.preview) {
          if (f.preview) URL.revokeObjectURL(f.preview);
        }
        return { ...f, ...patch };
      }),
    );
  }, []);

  const setProgress = useCallback((id: string, percent: number) => {
    // The last bit is the server's: it still has to file the photo.
    progressRef.current.set(id, Math.min(0.9, percent * 0.009));
  }, []);

  const addFiles = useCallback(
    (newFiles: File[], eventId: string, options?: { eventSlug?: string }) => {
      const validFiles: File[] = [];
      const rejectedFiles: string[] = [];
      newFiles.map(withInferredType).forEach((file) => {
        if (!isSupportedUploadType(file)) {
          rejectedFiles.push(`${file.name} isn't a photo or video`);
          return;
        }
        const isVideo = ALLOWED_VIDEO_TYPES.includes(file.type);
        if (!isVideo && file.size > MAX_IMAGE_SIZE) {
          rejectedFiles.push(`${file.name} is over 50 MB`);
          return;
        }
        if (isVideo && file.size > MAX_VIDEO_SIZE) {
          rejectedFiles.push(`${file.name} is over 5 GB`);
          return;
        }
        validFiles.push(file);
      });
      if (rejectedFiles.length > 0) {
        const count = rejectedFiles.length;
        const message =
          count <= 3
            ? `${rejectedFiles.join(". ")}.`
            : `${rejectedFiles.slice(0, 2).join(". ")}. Same goes for ${count - 2} more.`;
        setError(message);
      }
      if (validFiles.length === 0) {
        if (rejectedFiles.length > 0) {
          track("upload_rejected", {
            event_id: eventId,
            rejected_count: rejectedFiles.length,
            attempted_count: newFiles.length,
          });
        }
        return;
      }

      const batchId = crypto.randomUUID?.() ?? Math.random().toString(36);
      activeBatchIdRef.current = batchId;
      track("upload_added", {
        batch_id: batchId,
        event_id: eventId,
        file_count: validFiles.length,
        rejected_count: rejectedFiles.length,
        image_count: validFiles.filter(
          (f) => !ALLOWED_VIDEO_TYPES.includes(f.type),
        ).length,
        video_count: validFiles.filter((f) =>
          ALLOWED_VIDEO_TYPES.includes(f.type),
        ).length,
        total_bytes: validFiles.reduce((sum, f) => sum + f.size, 0),
      });

      let eventSlug = options?.eventSlug;
      if (!eventSlug) {
        const album = document
          .querySelector("[data-upload-album]")
          ?.getAttribute("data-upload-album");
        const match = window.location.pathname.match(/^\/events\/([^/]+)/);
        if (match && (!album || album === eventId)) eventSlug = match[1];
      }

      // Same (name, size, lastModified) twice in a batch or already queued.
      const seen = new Set(
        filesRef.current
          .filter((f) => f.eventId === eventId && f.status !== "cancelled")
          .map((f) => `${f.file.name}:${f.file.size}:${f.file.lastModified}`),
      );
      const rows: UploadFile[] = validFiles.map((file) => {
        const key = `${file.name}:${file.size}:${file.lastModified}`;
        const repeated = seen.has(key);
        seen.add(key);
        const kind = ALLOWED_VIDEO_TYPES.includes(file.type)
          ? "video"
          : "image";
        return {
          id: crypto.randomUUID?.() ?? Math.random().toString(36).slice(2),
          file,
          // HEIC can't be shown by most browsers until it is converted.
          preview:
            kind === "image" && !looksLikeHeic(file)
              ? URL.createObjectURL(file)
              : "",
          status: repeated ? "duplicate" : "pending",
          eventId,
          eventSlug,
          kind,
        };
      });
      const checkable = rows.filter(
        (row) => row.status === "pending" && !looksLikeHeic(row.file),
      );
      rows.forEach((row) => {
        if (row.status === "pending") heldRef.current.add(row.id);
      });
      setFiles((prev) => [...prev, ...rows]);
      setIsUploading(true);

      void (async () => {
        const duplicateIds = new Set<string>();
        try {
          for (let i = 0; i < checkable.length; i += DUPLICATE_CHECK_CHUNK) {
            const chunk = checkable.slice(i, i + DUPLICATE_CHECK_CHUNK);
            const { duplicates } = await checkDuplicateUploads(
              eventId,
              chunk.map((row) => ({
                name: row.file.name,
                size: row.file.size,
              })),
            );
            duplicates.forEach((index) => {
              if (chunk[index]) duplicateIds.add(chunk[index].id);
            });
          }
        } catch (checkError) {
          // Never block an upload because the pre-check failed.
          logger.warn("Duplicate check failed:", checkError);
        }
        rows.forEach((row) => {
          heldRef.current.delete(row.id);
        });
        setFiles((prev) =>
          prev.map((f) =>
            duplicateIds.has(f.id) && f.status === "pending"
              ? { ...f, status: "duplicate" }
              : f,
          ),
        );
      })();
    },
    [],
  );

  const abortAndForget = useCallback((file: UploadFile) => {
    file.abortController?.abort();
    heldRef.current.delete(file.id);
    preparedRef.current.delete(file.id);
    progressRef.current.delete(file.id);
  }, []);

  const removeFile = useCallback(
    (id: string) => {
      const file = filesRef.current.find((f) => f.id === id);
      if (file) {
        if (file.preview) URL.revokeObjectURL(file.preview);
        abortAndForget(file);
      }
      setFiles((prev) => prev.filter((f) => f.id !== id));
    },
    [abortAndForget],
  );

  const cancelFile = useCallback((id: string) => {
    const file = filesRef.current.find((f) => f.id === id);
    if (!file || !isRunnable(file)) return;
    file.abortController?.abort();
    heldRef.current.delete(id);
    setFiles((prev) =>
      prev.map((f) =>
        f.id === id ? { ...f, status: "cancelled", error: undefined } : f,
      ),
    );
  }, []);

  const cancelUpload = useCallback(() => {
    track("upload_cancelled", {
      batch_id: activeBatchIdRef.current,
      total_count: filesRef.current.length,
      active_count: filesRef.current.filter(isRunnable).length,
    });
    filesRef.current.filter(isRunnable).forEach((f) => {
      f.abortController?.abort();
      heldRef.current.delete(f.id);
    });
    setFiles((prev) =>
      prev.map((f) =>
        isRunnable(f) ? { ...f, status: "cancelled", error: undefined } : f,
      ),
    );
  }, []);

  const retryWhere = useCallback((match: (f: UploadFile) => boolean) => {
    progressRef.current.clear();
    setFiles((prev) =>
      prev.map((f) =>
        match(f)
          ? {
              ...f,
              status: "pending",
              error: undefined,
              abortController: undefined,
            }
          : f,
      ),
    );
    setIsUploading(true);
  }, []);
  const retryFile = useCallback(
    (id: string) =>
      retryWhere(
        (f) =>
          f.id === id &&
          !f.invalidImage &&
          (f.status === "error" || f.status === "cancelled"),
      ),
    [retryWhere],
  );
  const retryAll = useCallback(
    () => retryWhere((f) => f.status === "error" && !f.invalidImage),
    [retryWhere],
  );

  const clearCompleted = useCallback(() => {
    filesRef.current.forEach((f) => {
      if (!isRunnable(f)) {
        if (f.preview) URL.revokeObjectURL(f.preview);
        preparedRef.current.delete(f.id);
        progressRef.current.delete(f.id);
      }
    });
    setFiles((prev) => prev.filter(isRunnable));
  }, []);

  const startUpload = useCallback(
    async (fileObj: UploadFile) => {
      const fileId = fileObj.id;
      const abortController = new AbortController();
      const { signal } = abortController;
      let imagePreparation: "inspection" | "heif_conversion" | undefined;
      progressRef.current.set(fileId, 0);
      patchFile(fileId, {
        status: "uploading",
        abortController,
        converting:
          looksLikeHeic(fileObj.file) && !preparedRef.current.has(fileId),
      });
      try {
        const startedAt = performance.now();
        let prepared = preparedRef.current.get(fileId);
        if (!prepared) {
          if (fileObj.kind === "video") {
            const [poster, metadata] = await Promise.all([
              generateVideoPoster(fileObj.file, signal),
              extractMetadata(fileObj.file),
            ]);
            prepared = {
              file: fileObj.file,
              metadata: {
                ...metadata,
                width: poster.width ?? metadata.width,
                height: poster.height ?? metadata.height,
              },
              poster: poster.blob,
            };
            if (poster.blob) {
              patchFile(fileId, { preview: URL.createObjectURL(poster.blob) });
            }
          } else {
            imagePreparation = "inspection";
            const image = await inspectImageUpload(fileObj.file, signal);
            if (image.convert) {
              imagePreparation = "heif_conversion";
              patchFile(fileId, { converting: true });
              const converted = await heicLimiterRef.current(() =>
                convertHeicToJpeg(image.file, signal),
              );
              prepared = { ...converted, poster: null };
            } else {
              prepared = {
                file: image.file,
                metadata: await extractMetadata(image.file),
                poster: null,
              };
            }
            if (signal.aborted) return;
            patchFile(fileId, {
              converting: false,
              ...(prepared.file !== fileObj.file && {
                preview: URL.createObjectURL(prepared.file),
              }),
            });
            imagePreparation = undefined;
          }
          preparedRef.current.set(fileId, prepared);
        }
        if (signal.aborted) throw new Error("Upload cancelled");
        const { file, metadata, poster } = prepared;

        let s3Key: string;
        let mediaId: string;
        let posterKey: string | null = null;
        const uploadPoster = async (
          thumbnailUploadUrl: string | undefined,
          thumbnailS3Key: string | null | undefined,
        ) => {
          if (!poster || !thumbnailUploadUrl || !thumbnailS3Key) return;
          try {
            await uploadToPresignedUrl(
              thumbnailUploadUrl,
              poster,
              "image/jpeg",
              () => {},
              signal,
            );
            posterKey = thumbnailS3Key;
          } catch (posterError) {
            if (isCancelledError(posterError)) throw posterError;
            logger.warn("Poster upload failed:", posterError);
          }
        };
        const expired = (e: unknown) =>
          e instanceof UploadError && e.status === 403;

        if (file.size > MULTIPART_THRESHOLD) {
          const result = await withRetry(
            () =>
              uploadMultipartToS3(
                file,
                fileObj.eventId,
                (percent) => setProgress(fileId, percent),
                signal,
              ),
            { signal, attempts: 3, shouldRetry: (e) => isRetryableError(e) },
          );
          s3Key = result.s3Key;
          mediaId = result.mediaId;
          await uploadPoster(result.thumbnailUploadUrl, result.thumbnailS3Key);
        } else {
          // Fresh presigned URL per attempt, so an expired URL is just
          // another retry. Network/5xx retries happen inside the PUT itself.
          const presigned = await withRetry(
            async () => {
              const result = await withRetry(
                async () => {
                  const r = await getPresignedUrl(
                    fileObj.eventId,
                    file.name,
                    file.type,
                    file.size,
                  );
                  if (!r.success || !r.s3Key || !r.mediaId || !r.uploadUrl) {
                    throw serverError(r.error, "Failed to get upload URL");
                  }
                  return r;
                },
                { signal },
              );
              await uploadToPresignedUrl(
                result.uploadUrl,
                file,
                file.type,
                (percent) => setProgress(fileId, percent),
                signal,
              );
              return result;
            },
            { signal, shouldRetry: expired },
          );
          s3Key = presigned.s3Key as string;
          mediaId = presigned.mediaId as string;
          await uploadPoster(
            presigned.thumbnailUploadUrl,
            presigned.thumbnailS3Key,
          );
        }

        progressRef.current.set(fileId, 0.94);
        patchFile(fileId, { status: "processing" });
        const isVideo = fileObj.kind === "video";
        const result = await withRetry(
          async () => {
            const r = await finalizeOnServer(
              mediaId,
              fileObj.eventId,
              {
                filename: file.name,
                fileSize: file.size,
                mimeType: file.type,
                width: metadata.width || null,
                height: metadata.height || null,
                takenAt: (
                  metadata.takenAt ?? new Date(file.lastModified)
                ).toISOString(),
                exifData: metadata.exifData,
                s3Key,
                thumbnailS3Key: isVideo ? posterKey : null,
                thumbnailFailed: isVideo && !posterKey,
                thumbnailError: null,
              },
              signal,
            );
            if (!r.success || r.error) {
              throw serverError(r.error, "Failed to finalize upload");
            }
            return r;
          },
          { signal },
        );

        const elapsedMs = performance.now() - startedAt;
        processingDurationRef.current = processingDurationRef.current
          ? processingDurationRef.current * 0.75 + elapsedMs * 0.25
          : elapsedMs;
        if (processingDurationRef.current < PROCESSING_FAST_MS) {
          const nextStage = UPLOAD_CONCURRENCY_STAGES.find(
            (stage) => stage > liveProcessingLimitRef.current,
          );
          liveProcessingLimitRef.current = Math.min(
            MAX_LIVE_CONCURRENCY,
            nextStage ?? liveProcessingLimitRef.current,
          );
        } else if (processingDurationRef.current > PROCESSING_SLOW_MS) {
          liveProcessingLimitRef.current =
            [...UPLOAD_CONCURRENCY_STAGES]
              .reverse()
              .find((stage) => stage < liveProcessingLimitRef.current) ??
            MIN_LIVE_CONCURRENCY;
        }
        successSinceRefreshRef.current = true;
        preparedRef.current.delete(fileId);
        progressRef.current.set(fileId, 1);
        patchFile(fileId, {
          status: "success",
          finishedAt: performance.now(),
          converting: false,
        });
        if ("item" in result && result.item) {
          dispatchPhotosUploaded({
            eventId: fileObj.eventId,
            item: result.item,
          });
        }
      } catch (uploadError) {
        if (signal.aborted || isCancelledError(uploadError)) return;
        logger.error("Upload error:", uploadError);
        const invalidImage = uploadError instanceof InvalidImageFileError;
        if (imagePreparation) {
          track("upload_image_preparation_failed", {
            stage: imagePreparation,
            reason: invalidImage ? "invalid_image" : "preparation_error",
          });
        } else if (isOnline()) {
          const lower = (current: number) =>
            Math.max(
              MIN_LIVE_CONCURRENCY,
              [...UPLOAD_CONCURRENCY_STAGES]
                .reverse()
                .find((stage) => stage < current) ?? MIN_LIVE_CONCURRENCY,
            );
          liveUploadLimitRef.current = lower(liveUploadLimitRef.current);
          liveProcessingLimitRef.current = lower(
            liveProcessingLimitRef.current,
          );
        }
        patchFile(fileId, {
          status: "error",
          converting: false,
          invalidImage,
          error: readableError(uploadError),
        });
      }
    },
    [patchFile, setProgress],
  );

  useEffect(() => {
    if (!isUploading) {
      setUploadSpeed(0);
      setTimeRemaining(null);
      lastBytesLoadedRef.current = 0;
      smoothedSpeedRef.current = 0;
      liveUploadLimitRef.current = INITIAL_LIVE_CONCURRENCY;
      liveProcessingLimitRef.current = INITIAL_LIVE_CONCURRENCY;
      stableFastSamplesRef.current = 0;
      processingDurationRef.current = 0;
      return;
    }
    // Count from now, not from when the page opened.
    lastTimeRef.current = Date.now();
    const interval = setInterval(() => {
      const current = filesRef.current;
      const now = Date.now();
      const timeDiff = (now - lastTimeRef.current) / 1000;
      if (timeDiff >= 0.5) {
        const counted = current.filter(
          (f) =>
            f.status !== "duplicate" &&
            f.status !== "cancelled" &&
            f.status !== "error",
        );
        const totalBytesUploaded = counted.reduce((acc, f) => {
          if (f.status === "success" || f.status === "processing") {
            return acc + f.file.size;
          }
          if (f.status === "uploading") {
            return acc + f.file.size * progressOf(f.id);
          }
          return acc;
        }, 0);
        if (totalBytesUploaded > lastBytesLoadedRef.current) {
          const bytesDiff = totalBytesUploaded - lastBytesLoadedRef.current;
          const currentSpeed = bytesDiff / timeDiff;
          const alpha = 0.1;
          const newSmoothedSpeed =
            smoothedSpeedRef.current === 0
              ? currentSpeed
              : currentSpeed * alpha + smoothedSpeedRef.current * (1 - alpha);
          smoothedSpeedRef.current = newSmoothedSpeed;
          setUploadSpeed(newSmoothedSpeed);
          const activeUploadCount = current.filter(
            (f) => f.status === "uploading",
          ).length;
          const nowMs = Date.now();
          const canAdjust = nowMs - lastConcurrencyChangeRef.current > 2000;
          const effectiveActiveCount = Math.max(1, activeUploadCount);
          const bytesPerActiveUpload = newSmoothedSpeed / effectiveActiveCount;
          if (canAdjust && activeUploadCount >= liveUploadLimitRef.current) {
            const targetStage = UPLOAD_CONCURRENCY_STAGES.findLastIndex(
              (stage, index) =>
                newSmoothedSpeed >= STAGE_SPEEDS[index] &&
                (stage <= 24 ||
                  bytesPerActiveUpload >= MIN_EFFICIENT_BYTES_PER_UPLOAD),
            );
            const targetLimit =
              UPLOAD_CONCURRENCY_STAGES[Math.max(0, targetStage)] ??
              MIN_LIVE_CONCURRENCY;
            if (targetLimit > liveUploadLimitRef.current) {
              stableFastSamplesRef.current += 1;
              if (stableFastSamplesRef.current >= 2) {
                liveUploadLimitRef.current = Math.min(
                  MAX_LIVE_CONCURRENCY,
                  Math.max(
                    liveUploadLimitRef.current + 1,
                    UPLOAD_CONCURRENCY_STAGES.find(
                      (stage) => stage > liveUploadLimitRef.current,
                    ) ?? MAX_LIVE_CONCURRENCY,
                  ),
                );
                liveProcessingLimitRef.current = Math.max(
                  liveProcessingLimitRef.current,
                  liveUploadLimitRef.current,
                );
                stableFastSamplesRef.current = 0;
                lastConcurrencyChangeRef.current = nowMs;
              }
            } else if (
              newSmoothedSpeed < SLOW_UPLOAD_BYTES_PER_SECOND ||
              bytesPerActiveUpload < MIN_EFFICIENT_BYTES_PER_UPLOAD / 2
            ) {
              const lowerStage = [...UPLOAD_CONCURRENCY_STAGES]
                .reverse()
                .find((stage) => stage < liveUploadLimitRef.current);
              liveUploadLimitRef.current = lowerStage ?? MIN_LIVE_CONCURRENCY;
              liveProcessingLimitRef.current = Math.min(
                liveProcessingLimitRef.current,
                Math.max(liveUploadLimitRef.current, MIN_LIVE_CONCURRENCY),
              );
              stableFastSamplesRef.current = 0;
              lastConcurrencyChangeRef.current = nowMs;
            } else {
              stableFastSamplesRef.current = 0;
            }
          }
        } else if (
          totalBytesUploaded === lastBytesLoadedRef.current &&
          timeDiff > 2
        ) {
          smoothedSpeedRef.current = smoothedSpeedRef.current * 0.98;
          setUploadSpeed(smoothedSpeedRef.current);
        }
        const totalBytes = counted.reduce((acc, f) => acc + f.file.size, 0);
        const remainingBytes = totalBytes - totalBytesUploaded;
        if (smoothedSpeedRef.current > 1024) {
          const estimate = Math.ceil(
            (remainingBytes / smoothedSpeedRef.current) * 1.05,
          );
          setTimeRemaining(estimate);
        } else if (remainingBytes === 0) {
          setTimeRemaining(0);
        }
        lastBytesLoadedRef.current = totalBytesUploaded;
        lastTimeRef.current = now;
      }
    }, 500);
    return () => clearInterval(interval);
  }, [isUploading, progressOf]);

  useEffect(() => {
    if (!isUploading) return;
    const pendingFiles = files.filter(
      (f) => f.status === "pending" && !heldRef.current.has(f.id),
    );
    const heldCount = files.filter(
      (f) => f.status === "pending" && heldRef.current.has(f.id),
    ).length;
    const uploadingFiles = files.filter((f) => f.status === "uploading");
    const processingFiles = files.filter((f) => f.status === "processing");
    if (pendingFiles.length === 0) {
      if (
        heldCount === 0 &&
        uploadingFiles.length === 0 &&
        processingFiles.length === 0
      ) {
        const successCount = files.filter((f) => f.status === "success").length;
        const errorCount = files.filter((f) => f.status === "error").length;
        track("upload_finished", {
          batch_id: activeBatchIdRef.current,
          total_count: files.length,
          success_count: successCount,
          error_count: errorCount,
        });
        activeBatchIdRef.current = null;
        setIsUploading(false);
        if (successSinceRefreshRef.current) {
          successSinceRefreshRef.current = false;
          router.refresh();
        }
      }
      return;
    }
    // Offline: hold the queue. Running uploads wait and resume by themselves.
    if (!online) return;
    const adaptiveLimits = getAdaptiveUploadLimits();
    const maxUploads = Math.min(
      MAX_CONCURRENT_UPLOADS,
      adaptiveLimits.maxUploads,
      liveUploadLimitRef.current,
    );
    const maxProcessing = Math.min(
      MAX_CONCURRENT_PROCESSING,
      adaptiveLimits.maxProcessing,
      liveProcessingLimitRef.current,
    );
    if (
      uploadingFiles.length < maxUploads &&
      processingFiles.length < maxProcessing
    ) {
      const uploadSlots = maxUploads - uploadingFiles.length;
      const processingSlots = maxProcessing - processingFiles.length;
      const slotsAvailable = Math.min(uploadSlots, processingSlots);
      if (slotsAvailable > 0) {
        pendingFiles.slice(0, slotsAvailable).forEach((file) => {
          void startUpload(file);
        });
      }
    }
  }, [files, isUploading, startUpload, router, online]);

  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (filesRef.current.some(isRunnable)) {
        e.preventDefault();
        e.returnValue = "Your photos are still uploading.";
        return e.returnValue;
      }
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, []);

  const contextValue = useMemo(
    () => ({
      files,
      addFiles,
      removeFile,
      cancelUpload,
      cancelFile,
      retryFile,
      retryAll,
      isUploading,
      isMinimized,
      setIsMinimized,
      clearCompleted,
      error,
      setError,
      uploadSpeed,
      timeRemaining,
      online,
      progressOf,
    }),
    [
      files,
      addFiles,
      removeFile,
      cancelUpload,
      cancelFile,
      retryFile,
      retryAll,
      isUploading,
      isMinimized,
      clearCompleted,
      error,
      uploadSpeed,
      timeRemaining,
      online,
      progressOf,
    ],
  );
  return (
    <UploadContext.Provider value={contextValue}>
      {children}
    </UploadContext.Provider>
  );
}
