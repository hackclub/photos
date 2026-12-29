"use client";
import { IconDownload } from "@tabler/icons-react";
import { useRef, useState } from "react";
import { buttonClass, COMPACT } from "@/components/ui/button-class";
import ServerActionModal from "@/components/ui/ServerActionModal";
import { logger } from "@/lib/client-logger";
import { plainError } from "@/lib/plain-error";

interface Props {
  eventId: string;
  eventName: string;
  mediaCount: number;
  isAdmin: boolean;
}
export default function DownloadAllButton({
  eventId,
  eventName,
  mediaCount,
  isAdmin,
}: Props) {
  const [preparing, setPreparing] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [completed, setCompleted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<{
    current: number;
    total: number;
  } | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  if (!isAdmin) return null;
  const handleCancel = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setPreparing(false);
    setDownloading(false);
    setCompleted(false);
    setError(null);
    setProgress(null);
  };
  const handleDownload = async () => {
    setPreparing(true);
    setCompleted(false);
    setError(null);
    setProgress(null);
    const controller = new AbortController();
    abortControllerRef.current = controller;
    try {
      const prepareResponse = await fetch(
        `/api/events/${eventId}/download/prepare`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({}),
          signal: controller.signal,
        },
      );
      if (!prepareResponse.ok) {
        const data = await prepareResponse.json();
        setError(plainError(data.error));
        return;
      }
      const { downloadId, fileCount } = await prepareResponse.json();
      setProgress({ current: fileCount, total: fileCount });
      setPreparing(false);
      setDownloading(true);
      const a = document.createElement("a");
      a.href = `/api/events/${eventId}/download/${downloadId}`;
      a.download = `${eventName.toLowerCase().replace(/\s+/g, "-")}-photos.zip`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => {
        setCompleted(true);
        setDownloading(false);
      }, 1500);
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        return;
      }
      logger.error("Download error:", err);
      setError("That didn't work. Try again?");
      setPreparing(false);
      setDownloading(false);
    } finally {
      abortControllerRef.current = null;
      if (!error) {
        setTimeout(() => {
          setPreparing(false);
          setDownloading(false);
          setCompleted(false);
        }, 3000);
      }
    }
  };
  return (
    <>
      <div className="contents">
        <button
          type="button"
          onClick={handleDownload}
          disabled={downloading}
          title="Up to 10,000 files or 50 GB. 3 times an hour."
          className={buttonClass("secondary", "md", COMPACT)}
        >
          <IconDownload size={18} stroke={2.5} />
          <span className="max-sm:sr-only">Download all</span>
        </button>
        {error && <p className="w-full text-sm font-bold">{error}</p>}
      </div>

      <ServerActionModal
        isOpen={preparing || downloading || completed}
        isLoading={preparing || downloading}
        isSuccess={completed}
        title={preparing ? "Zipping it all up" : "Here it comes"}
        message={preparing ? "Big albums take a bit." : "It starts by itself."}
        successTitle="It's downloading!"
        successMessage="Check your downloads."
        type="download"
        progress={progress}
        onClose={handleCancel}
      />
    </>
  );
}
