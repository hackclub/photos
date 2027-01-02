"use client";
import Image from "next/image";
import { useCallback, useEffect, useState } from "react";
import { useDropzone } from "react-dropzone";
import {
  deleteEventBanner,
  deleteSeriesBanner,
  uploadEventBanner,
  uploadSeriesBanner,
} from "@/features/gallery/media-actions";
import ConfirmModal from "@/components/ui/confirm-modal";
import { Button } from "@/components/ui/kit";
import LoadingSpinner from "@/components/ui/loading-spinner";
import { cn } from "@/lib/cn";
import { plainError } from "@/lib/plain-error";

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
    <div className="mb-5">
      <div
        {...getRootProps()}
        className={cn(
          "relative w-full overflow-hidden rounded-panel bg-surface transition-[background-color,scale] duration-300 ease-spring",
          previewUrl ? "aspect-[8/3]" : "h-28",
          isDragActive && "scale-[1.02] bg-raised",
        )}
      >
        <input {...getInputProps()} />
        {previewUrl ? (
          <Image
            src={previewUrl}
            alt="Banner"
            fill
            className="object-cover"
            sizes="(max-width: 768px) 100vw, 768px"
            unoptimized
          />
        ) : (
          <button
            type="button"
            onClick={open}
            disabled={uploading}
            className="size-full text-[15px] font-semibold text-ink-2 transition-colors hover:text-ink"
          >
            {isDragActive ? "Let go!" : "Add a banner"}
          </button>
        )}
        {uploading ? (
          <div className="absolute inset-0 flex items-center justify-center bg-black/60">
            <LoadingSpinner />
          </div>
        ) : null}
      </div>
      {previewUrl ? (
        <div className="-mx-3 mt-1 flex">
          <Button
            size="sm"
            variant="ghost"
            onClick={open}
            disabled={uploading || deleting}
          >
            Change banner
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setShowDeleteModal(true)}
            disabled={uploading || deleting}
          >
            {deleting ? (
              <LoadingSpinner size="sm" label="Removing" />
            ) : (
              "Remove"
            )}
          </Button>
        </div>
      ) : null}

      {error ? (
        <p role="alert" className="mt-2 text-sm text-danger">
          {plainError(error)}
        </p>
      ) : null}

      <ConfirmModal
        isOpen={showDeleteModal}
        onClose={() => setShowDeleteModal(false)}
        onConfirm={handleDeleteConfirm}
        title="Remove the banner?"
        message="You can always add another one."
        confirmText="Remove it"
        cancelText="Keep it"
        danger={true}
        timerSeconds={0}
        disabled={deleting}
      />
    </div>
  );
}
