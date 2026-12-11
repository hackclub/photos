"use client";
import { IconPhoto } from "@tabler/icons-react";
import Image from "next/image";
import { useCallback, useEffect, useState } from "react";
import { useDropzone } from "react-dropzone";
import {
  deleteEventBanner,
  deleteSeriesBanner,
  uploadEventBanner,
  uploadSeriesBanner,
} from "@/app/actions/media";
import ConfirmModal from "@/components/ui/ConfirmModal";
import { Button } from "@/components/ui/kit";
import LoadingSpinner from "@/components/ui/LoadingSpinner";
import { cn } from "@/lib/cn";

interface BannerUploadProps {
  type: "event" | "series";
  id: string;
  currentBannerS3Key?: string | null;
  onUploadSuccess?: (s3Key: string) => void;
  onDeleteSuccess?: () => void;
}
export default function BannerUpload({
  type,
  id,
  currentBannerS3Key,
  onUploadSuccess,
  onDeleteSuccess,
}: BannerUploadProps) {
  const noun = type === "series" ? "folder" : "album";
  const [uploading, setUploading] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  useEffect(() => {
    if (!currentBannerS3Key || previewUrl) return;
    const assetType = type === "series" ? "series-banner" : "event-banner";
    setPreviewUrl(`/assets/${assetType}/${id}?t=${Date.now()}`);
  }, [currentBannerS3Key, previewUrl, type, id]);
  const onDrop = useCallback(
    async (acceptedFiles: File[]) => {
      if (acceptedFiles.length === 0) return;
      const file = acceptedFiles[0];
      setError(null);
      setUploading(true);
      const reader = new FileReader();
      reader.onload = () => {
        setPreviewUrl(reader.result as string);
      };
      reader.readAsDataURL(file);
      try {
        const formData = new FormData();
        formData.append("banner", file);
        let result: {
          success?: boolean;
          error?: string;
          bannerS3Key?: string;
        };
        if (type === "series") {
          result = await uploadSeriesBanner(id, formData);
        } else {
          result = await uploadEventBanner(id, formData);
        }
        if (!result.success) {
          throw new Error(result.error || "Failed to upload banner");
        }
        if (result.bannerS3Key) {
          onUploadSuccess?.(result.bannerS3Key);
        }
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Failed to upload banner",
        );
        setPreviewUrl(null);
      } finally {
        setUploading(false);
      }
    },
    [type, id, onUploadSuccess],
  );
  const { getRootProps, getInputProps, isDragActive, open } = useDropzone({
    onDrop,
    accept: {
      "image/jpeg": [".jpg", ".jpeg"],
      "image/png": [".png"],
      "image/webp": [".webp"],
      "image/gif": [".gif"],
    },
    maxSize: 10 * 1024 * 1024,
    multiple: false,
    noClick: true,
    noKeyboard: true,
  });
  const handleDeleteConfirm = async () => {
    setDeleting(true);
    setError(null);
    try {
      let result: {
        success?: boolean;
        error?: string;
      };
      if (type === "series") {
        result = await deleteSeriesBanner(id);
      } else {
        result = await deleteEventBanner(id);
      }
      if (!result.success) {
        throw new Error(result.error || "Failed to delete banner");
      }
      setPreviewUrl(null);
      setShowDeleteModal(false);
      onDeleteSuccess?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete banner");
    } finally {
      setDeleting(false);
    }
  };
  return (
    <div>
      <div
        {...getRootProps()}
        className={cn(
          "relative aspect-video w-full overflow-hidden rounded-ctl border bg-surface transition-colors",
          previewUrl ? "border-line" : "border-dashed border-line-strong",
          isDragActive && "border-ink bg-raised",
        )}
      >
        <input {...getInputProps()} />
        {previewUrl ? (
          <Image
            src={previewUrl}
            alt="Banner preview"
            fill
            className="object-cover"
            sizes="(max-width: 768px) 100vw, 672px"
            unoptimized
          />
        ) : (
          <button
            type="button"
            onClick={open}
            disabled={uploading}
            className="flex size-full flex-col items-center justify-center gap-2 text-ink-3 transition-colors hover:text-ink-2"
          >
            <IconPhoto size={28} stroke={1.5} />
            <span className="text-sm text-ink-2">
              {isDragActive
                ? "Drop to upload"
                : "Drop an image, or click to browse"}
            </span>
            <span className="text-xs">JPG, PNG, WebP or GIF, up to 10 MB</span>
          </button>
        )}
        {uploading ? (
          <div className="absolute inset-0 flex items-center justify-center bg-black/60">
            <LoadingSpinner />
          </div>
        ) : null}
      </div>

      <div className="mt-2.5 flex items-center justify-between gap-3">
        <p className="text-xs text-ink-3">
          Shown at the top of this {noun}. Resized to 2000px wide.
        </p>
        {previewUrl ? (
          <div className="flex shrink-0 gap-2">
            <Button size="sm" onClick={open} disabled={uploading || deleting}>
              Replace
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setShowDeleteModal(true)}
              disabled={uploading || deleting}
            >
              {deleting ? (
                <LoadingSpinner size="sm" label="Removing…" />
              ) : (
                "Remove"
              )}
            </Button>
          </div>
        ) : null}
      </div>

      {error ? <p className="mt-2 text-xs text-red-400">{error}</p> : null}

      <ConfirmModal
        isOpen={showDeleteModal}
        onClose={() => setShowDeleteModal(false)}
        onConfirm={handleDeleteConfirm}
        title="Remove banner"
        message="Remove this banner image? This cannot be undone."
        confirmText="Remove banner"
        cancelText="Cancel"
        danger={true}
        timerSeconds={0}
        disabled={deleting}
      />
    </div>
  );
}
