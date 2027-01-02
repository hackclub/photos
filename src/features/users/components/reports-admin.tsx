"use client";
import { IconEye, IconTrash } from "@tabler/icons-react";
import dynamic from "next/dynamic";
import Image from "next/image";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/layout/auth-provider";
import ConfirmModal from "@/components/ui/confirm-modal";
import { EmptyState } from "@/components/ui/kit";
import LoadingSpinner from "@/components/ui/loading-spinner";
import UserAvatar from "@/components/ui/user-avatar";
import { RowMenu } from "@/features/admin/components/row-menu";
import { getLibraryItem } from "@/features/gallery/actions";
import { getBulkMediaUrls } from "@/features/gallery/bulk-actions";
import VideoIndicator from "@/features/gallery/components/video-indicator";
import { deleteMedia } from "@/features/gallery/media-actions";
import { banUser } from "@/features/users/actions";
import { getReports, resolveReport } from "@/features/users/report-actions";
import { logger } from "@/lib/client-logger";
import type { MediaItem } from "@/lib/media-types";

const Lightbox = dynamic(
  () =>
    import("@/features/lightbox/components/lightbox").then((m) => m.Lightbox),
  { ssr: false },
);

interface Report {
  id: string;
  mediaId: string;
  reporterId: string;
  reason: string;
  status: "pending" | "resolved" | "ignored";
  createdAt: Date;
  media: {
    id: string;
    s3Url: string;
    thumbnailS3Key: string | null;
    filename: string;
    mimeType: string;
    width: number | null;
    height: number | null;
    uploadedBy: {
      id: string;
      name: string;
      handle: string | null;
      email: string;
      slackId?: string | null;
    };
  };
  reporter: {
    id: string;
    name: string;
    handle: string | null;
    email: string;
    slackId?: string | null;
  };
  resolvedBy?: {
    id: string;
    name: string;
  } | null;
}
export default function ReportsClient() {
  const { user } = useAuth();
  const [reports, setReports] = useState<Report[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedMedia, setSelectedMedia] = useState<Report["media"] | null>(
    null,
  );
  const [reviewItem, setReviewItem] = useState<MediaItem | null>(null);
  const [presignedUrls, setPresignedUrls] = useState<Record<string, string>>(
    {},
  );
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [showBanModal, setShowBanModal] = useState(false);
  const [banTarget, setBanTarget] = useState<"uploader" | "reporter">(
    "uploader",
  );
  const [selectedReport, setSelectedReport] = useState<Report | null>(null);
  useEffect(() => {
    const fetchReports = async () => {
      try {
        const result = await getReports();
        if (result.success && result.reports) {
          setReports(result.reports as unknown as Report[]);
        }
      } catch (error) {
        logger.error("Error fetching reports:", error);
      } finally {
        setLoading(false);
      }
    };
    fetchReports();
  }, []);
  useEffect(() => {
    const loadThumbnails = async () => {
      if (reports.length === 0) return;
      const thumbnailKeys = reports
        .map((r) => r.media?.thumbnailS3Key)
        .filter((key): key is string => !!key);
      if (thumbnailKeys.length === 0) return;
      try {
        const data = await getBulkMediaUrls(thumbnailKeys);
        setPresignedUrls(data.urls || {});
      } catch (error) {
        logger.error("Failed to load thumbnails:", error);
      }
    };
    loadThumbnails();
  }, [reports]);
  useEffect(() => {
    if (!selectedMedia) {
      setReviewItem(null);
      return;
    }
    let cancelled = false;
    void getLibraryItem(selectedMedia.id).then((item) => {
      if (!cancelled) setReviewItem(item);
    });
    return () => {
      cancelled = true;
    };
  }, [selectedMedia]);
  const handleResolve = async (
    reportId: string,
    status: "resolved" | "ignored",
  ) => {
    setActionLoading(reportId);
    try {
      const result = await resolveReport(reportId, status);
      if (result.success) {
        setReports(
          reports.map((r) => (r.id === reportId ? { ...r, status } : r)),
        );
      }
    } catch (error) {
      logger.error("Error resolving report:", error);
    } finally {
      setActionLoading(null);
    }
  };
  const sortedReports = [...reports].sort((a, b) => {
    if (a.status === "pending" && b.status !== "pending") return -1;
    if (a.status !== "pending" && b.status === "pending") return 1;
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });
  const handleDeleteMedia = async () => {
    if (!selectedReport) return;
    setActionLoading(selectedReport.id);
    try {
      const result = await deleteMedia(selectedReport.mediaId);
      if (result.success) {
        await handleResolve(selectedReport.id, "resolved");
        setReports((prev) =>
          prev.map((r) =>
            r.mediaId === selectedReport.mediaId
              ? { ...r, status: "resolved" }
              : r,
          ),
        );
        if (selectedMedia?.id === selectedReport.mediaId) {
          setSelectedMedia(null);
        }
      }
    } catch (error) {
      logger.error("Error deleting media:", error);
    } finally {
      setActionLoading(null);
      setShowDeleteModal(false);
      setSelectedReport(null);
    }
  };
  const handleBanUser = async () => {
    if (!selectedReport) return;
    setActionLoading(selectedReport.id);
    try {
      const userId =
        banTarget === "uploader"
          ? selectedReport.media.uploadedBy.id
          : selectedReport.reporter.id;
      const reason =
        banTarget === "uploader"
          ? `Banned due to report on media ${selectedReport.mediaId}: ${selectedReport.reason}`
          : `Banned for abuse of reporting system (Report ID: ${selectedReport.id})`;
      const result = await banUser(userId, reason);
      if (result.success) {
        await handleResolve(selectedReport.id, "resolved");
      }
    } catch (error) {
      logger.error("Error banning user:", error);
    } finally {
      setActionLoading(null);
      setShowBanModal(false);
      setSelectedReport(null);
    }
  };
  if (loading) {
    return <LoadingSpinner center />;
  }
  return (
    <div>
      {sortedReports.length === 0 ? (
        <div className="rounded-panel bg-surface">
          <EmptyState
            title="No reports"
            description="Nothing has been reported. Check back later."
          />
        </div>
      ) : (
        <div className="rounded-panel bg-surface text-sm">
          <div className="sticky top-11 z-10 flex items-center gap-3 rounded-t-panel border-b border-line bg-canvas px-4 py-2 text-[13px] text-ink-2">
            <span className="w-20">Content</span>
            <span className="flex-1">Reason</span>
            <span className="hidden w-36 md:block">Reporter</span>
            <span className="hidden w-36 lg:block">Uploader</span>
            <span className="hidden w-24 sm:block">Status</span>
            <span className="w-8" />
          </div>
          <div className="divide-y divide-line">
            {sortedReports.map((report) => {
              const busy = actionLoading === report.id;
              return (
                <div
                  key={report.id}
                  className="flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-surface"
                >
                  <div className="w-20 shrink-0">
                    {report.media ? (
                      <button
                        type="button"
                        aria-label="Review reported content"
                        className="group relative block aspect-video w-full overflow-hidden rounded-md bg-raised"
                        onClick={() => {
                          setSelectedMedia(report.media);
                          setSelectedReport(report);
                        }}
                      >
                        {report.media.thumbnailS3Key &&
                        presignedUrls[report.media.thumbnailS3Key] ? (
                          <Image
                            src={presignedUrls[report.media.thumbnailS3Key]}
                            alt="Reported content"
                            fill
                            sizes="80px"
                            className="object-cover"
                          />
                        ) : (
                          <span className="flex size-full items-center justify-center text-ink-3">
                            <LoadingSpinner size="sm" />
                          </span>
                        )}
                        {report.media.mimeType.startsWith("video/") && (
                          <VideoIndicator />
                        )}
                        <span className="absolute inset-0 z-10 flex items-center justify-center bg-black/60 opacity-0 transition-opacity group-hover:opacity-100">
                          <IconEye
                            size={18}
                            stroke={1.75}
                            className="text-ink"
                          />
                        </span>
                      </button>
                    ) : (
                      <div className="flex aspect-video w-full flex-col items-center justify-center rounded-md border border-line text-ink-3">
                        <IconTrash size={14} stroke={1.5} />
                        <span className="text-[10px]">Deleted</span>
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-ink" title={report.reason}>
                      {report.reason}
                    </p>
                    <p className="truncate text-[13px] text-ink-2">
                      {new Date(report.createdAt).toLocaleDateString()}
                    </p>
                  </div>
                  <div className="hidden w-36 min-w-0 items-center gap-2 md:flex">
                    <UserAvatar user={report.reporter} size="sm" />
                    <div className="min-w-0">
                      <p className="truncate text-ink-2">
                        {report.reporter.name}
                      </p>
                      <p className="truncate text-[13px] text-ink-2">
                        @{report.reporter.handle || "user"}
                      </p>
                    </div>
                  </div>
                  <div className="hidden w-36 min-w-0 items-center gap-2 lg:flex">
                    {report.media ? (
                      <>
                        <UserAvatar user={report.media.uploadedBy} size="sm" />
                        <div className="min-w-0">
                          <p className="truncate text-ink-2">
                            {report.media.uploadedBy.name}
                          </p>
                          <p className="truncate text-[13px] text-ink-2">
                            @{report.media.uploadedBy.handle || "user"}
                          </p>
                        </div>
                      </>
                    ) : (
                      <span className="text-ink-3">Unknown</span>
                    )}
                  </div>
                  <span
                    className={`hidden w-24 text-xs capitalize sm:block ${
                      report.status === "pending" ? "text-danger" : "text-ink-3"
                    }`}
                  >
                    {report.status}
                  </span>
                  <div className="flex w-8 justify-end">
                    {report.status === "pending" ? (
                      <RowMenu
                        label="Report actions"
                        items={[
                          {
                            label: "Mark resolved",
                            disabled: busy,
                            onSelect: () =>
                              handleResolve(report.id, "resolved"),
                          },
                          {
                            label: "Ignore",
                            disabled: busy,
                            onSelect: () => handleResolve(report.id, "ignored"),
                          },
                          {
                            label: "Delete media",
                            danger: true,
                            hidden: !report.media,
                            disabled: busy,
                            onSelect: () => {
                              setSelectedReport(report);
                              setShowDeleteModal(true);
                            },
                          },
                          {
                            label: "Ban uploader",
                            danger: true,
                            hidden: !report.media,
                            disabled: busy,
                            onSelect: () => {
                              setSelectedReport(report);
                              setBanTarget("uploader");
                              setShowBanModal(true);
                            },
                          },
                        ]}
                      />
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {selectedMedia && reviewItem ? (
        <Lightbox
          items={[reviewItem]}
          currentId={reviewItem.id}
          origin={null}
          getThumb={() => null}
          onChange={() => {}}
          onClose={() => {
            setSelectedMedia(null);
            setSelectedReport(null);
          }}
          onGhost={() => {}}
          viewer={user ? { id: user.id, isAdmin: true } : null}
          onDeleted={() => {
            setSelectedMedia(null);
            setSelectedReport(null);
          }}
          onPatched={() => {}}
        />
      ) : null}

      <ConfirmModal
        isOpen={showDeleteModal}
        onClose={() => {
          setShowDeleteModal(false);
          setSelectedReport(null);
        }}
        onConfirm={handleDeleteMedia}
        title="Delete reported media"
        message="Are you sure you want to delete this media? This action cannot be undone."
        confirmText="Delete media"
        cancelText="Cancel"
        danger
      />

      <ConfirmModal
        isOpen={showBanModal}
        onClose={() => {
          setShowBanModal(false);
          setSelectedReport(null);
        }}
        onConfirm={handleBanUser}
        title={`Ban ${banTarget === "uploader" ? "Uploader" : "Reporter"}`}
        message={`Are you sure you want to ban ${
          banTarget === "uploader"
            ? selectedReport?.media?.uploadedBy.name
            : selectedReport?.reporter.name
        }? They will no longer be able to access the platform.`}
        confirmText={`Ban ${banTarget === "uploader" ? "Uploader" : "Reporter"}`}
        cancelText="Cancel"
        danger
      />
    </div>
  );
}
