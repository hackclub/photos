"use client";
import { IconUpload } from "@tabler/icons-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useUpload } from "@/components/providers/UploadProvider";
import { Button } from "@/components/ui/kit";

interface PhotoUploaderProps {
  eventId: string;
  onComplete?: (key?: string) => void;
  /** Used for the "View in album" link in the upload tray. */
  eventSlug?: string;
  /** Files to queue immediately (e.g. dropped before the album was chosen). */
  initialFiles?: File[];
}
export default function PhotoUploader({
  eventId,
  onComplete,
  eventSlug,
  initialFiles,
}: PhotoUploaderProps) {
  const { addFiles: queueFiles } = useUpload();
  const addFiles = useCallback(
    (list: File[], id: string) => {
      queueFiles(list, id, { eventSlug });
      onComplete?.();
    },
    [queueFiles, eventSlug, onComplete],
  );
  const queuedInitial = useRef(false);
  useEffect(() => {
    if (queuedInitial.current || !initialFiles?.length) return;
    queuedInitial.current = true;
    addFiles(initialFiles, eventId);
  }, [initialFiles, addFiles, eventId]);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const handleDragEnter = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  }, []);
  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  }, []);
  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
  }, []);
  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setIsDragging(false);
      if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
        addFiles(Array.from(e.dataTransfer.files), eventId);
      }
    },
    [addFiles, eventId],
  );
  const handleFileSelect = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      if (e.target.files && e.target.files.length > 0) {
        addFiles(Array.from(e.target.files), eventId);
        if (fileInputRef.current) {
          fileInputRef.current.value = "";
        }
      }
    },
    [addFiles, eventId],
  );
  return (
    <div
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={`rounded-panel border border-dashed bg-surface transition-colors ${
        isDragging ? "border-ink-2 bg-raised" : "border-line-strong"
      }`}
    >
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="image/*,video/*,.heic,.heif"
        onChange={handleFileSelect}
        className="hidden"
      />

      <div className="flex flex-col items-center px-4 py-8 text-center sm:py-12">
        <IconUpload size={24} stroke={1.5} className="mb-3 text-ink-3" />
        <Button variant="primary" onClick={() => fileInputRef.current?.click()}>
          Choose files
        </Button>
        <p className="mt-3 text-sm text-ink-2">
          {isDragging ? "Drop to upload" : "or drop them here"}
        </p>
        <p className="mt-1 text-xs text-ink-3">
          JPG, PNG, HEIC, WebP, GIF, MP4, MOV, WebM
        </p>
      </div>
    </div>
  );
}
