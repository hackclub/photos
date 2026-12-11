"use client";
import {
  IconCheck,
  IconCopy,
  IconDownload,
  IconRefresh,
} from "@tabler/icons-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { QRCodeSVG } from "qrcode.react";
import { useState } from "react";
import {
  addEventAdmin,
  addPendingEventAdminBySlackId,
  getEventAdmins,
  removeEventAdmin,
  removePendingEventAdminBySlackId,
} from "@/app/actions/admins";
import {
  deleteEvent,
  getEvent,
  regenerateInviteCode,
  updateEvent,
} from "@/app/actions/events";
import { AdminsPanel } from "@/components/admin/AdminsPanel";
import {
  type EventFormData,
  EventFormFields,
} from "@/components/admin/EventFormFields";
import {
  DangerZone,
  FormHeader,
  FormPage,
  FormSection,
  inputClass,
  StickyFooter,
} from "@/components/admin/form";
import BannerUpload from "@/components/media/BannerUpload";
import { buttonClass } from "@/components/ui/button-class";
import ConfirmModal from "@/components/ui/ConfirmModal";
import { Button } from "@/components/ui/kit";
import LoadingSpinner from "@/components/ui/LoadingSpinner";
import { logger } from "@/lib/client-logger";
import { cn } from "@/lib/cn";
import type { eventAdmins, events, series } from "@/lib/db/schema";
import type { PublicUser } from "@/lib/user-display";

interface EditEventClientProps {
  event: typeof events.$inferSelect;
  series: (typeof series.$inferSelect)[];
  initialAdmins: (typeof eventAdmins.$inferSelect & {
    user: PublicUser;
  })[];
  initialPendingAdmins?: {
    id: string;
    slackId: string;
    grantedAt: Date;
  }[];
  isGlobalAdmin: boolean;
  isSeriesAdmin: boolean;
}
export default function EditEventClient({
  event,
  series,
  initialAdmins,
  initialPendingAdmins = [],
  isGlobalAdmin,
  isSeriesAdmin,
}: EditEventClientProps) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [eventSlug] = useState(event.slug);
  const [inviteCode, setInviteCode] = useState(event.inviteCode || "");
  const [copied, setCopied] = useState<"invite" | "qr" | null>(null);
  const [regeneratingInvite, setRegeneratingInvite] = useState(false);
  const [admins, setAdmins] =
    useState<(typeof eventAdmins.$inferSelect & { user: PublicUser })[]>(
      initialAdmins,
    );
  const [pendingAdmins, setPendingAdmins] = useState(initialPendingAdmins);
  const [addingAdmin, setAddingAdmin] = useState(false);
  const [bannerS3Key, setBannerS3Key] = useState<string | null>(
    event.bannerS3Key || null,
  );
  const [adminToRemove, setAdminToRemove] = useState<string | null>(null);
  const [showDelete, setShowDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formData, setFormData] = useState<EventFormData>({
    name: event.name || "",
    slug: event.slug || "",
    description: event.description || "",
    seriesId: event.seriesId || "",
    visibility: event.visibility || "auth_required",
    requiresInvite: event.requiresInvite || false,
    eventDate: event.eventDate
      ? new Date(event.eventDate).toISOString().split("T")[0]
      : "",
    location: event.location || "",
    locationCity: event.locationCity || "",
    locationCountry: event.locationCountry || "",
    latitude: event.latitude?.toString() || "",
    longitude: event.longitude?.toString() || "",
  });
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const nextErrors: Record<string, string> = {};
    if (!formData.name.trim()) nextErrors.name = "Album name is required";
    if (!formData.slug.trim()) nextErrors.slug = "URL slug is required";
    else if (!/^[a-z0-9-]+$/.test(formData.slug))
      nextErrors.slug =
        "Slug can only contain lowercase letters, numbers, and hyphens";
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;
    setLoading(true);
    try {
      const result = await updateEvent(event.id, formData);
      if (result.success && result.event) {
        router.push(`/events/${result.event.slug}`);
      } else {
        throw new Error(result.error || "Failed to update album");
      }
    } catch (error: unknown) {
      logger.error("Error updating album:", error);
      const message =
        error instanceof Error ? error.message : "Failed to update album";
      alert(message);
    } finally {
      setLoading(false);
    }
  };
  const refetchEventData = async () => {
    try {
      const eventResult = await getEvent(event.id);
      if (eventResult.success && eventResult.event) {
        setBannerS3Key(eventResult.event.bannerS3Key || null);
      }
    } catch (error) {
      logger.error("Error refetching album:", error);
    }
  };
  const reloadAdmins = async () => {
    const adminsResult = await getEventAdmins(event.id);
    if (adminsResult.success) {
      setAdmins(adminsResult.admins || []);
      setPendingAdmins(adminsResult.pendingAdmins || []);
    }
  };
  const handleAddAdmin = async (user: { id: string; name: string }) => {
    setAddingAdmin(true);
    try {
      const result = await addEventAdmin(event.id, user.id);
      if (!result.success) {
        throw new Error(result.error || "Failed to add admin");
      }
      await reloadAdmins();
    } catch (error: unknown) {
      alert(error instanceof Error ? error.message : "An error occurred");
    } finally {
      setAddingAdmin(false);
    }
  };
  const handleAddPendingAdmin = async (slackId: string) => {
    try {
      const result = await addPendingEventAdminBySlackId(event.id, slackId);
      if (!result.success) {
        throw new Error(result.error || "Failed to add pending admin");
      }
      await reloadAdmins();
      return true;
    } catch (error: unknown) {
      alert(error instanceof Error ? error.message : "An error occurred");
      return false;
    }
  };
  const handleRemovePendingAdmin = async (slackId: string) => {
    try {
      const result = await removePendingEventAdminBySlackId(event.id, slackId);
      if (!result.success) {
        throw new Error(result.error || "Failed to remove pending admin");
      }
      setPendingAdmins((current) =>
        current.filter((admin) => admin.slackId !== slackId),
      );
    } catch (error: unknown) {
      alert(error instanceof Error ? error.message : "An error occurred");
    }
  };
  const handleRemoveAdminConfirm = async () => {
    if (!adminToRemove) return;
    try {
      const result = await removeEventAdmin(event.id, adminToRemove);
      if (!result.success)
        throw new Error(result.error || "Failed to remove admin");
      setAdmins(admins.filter((a) => a.userId !== adminToRemove));
    } catch (error) {
      logger.error("Error removing admin:", error);
      alert("Failed to remove admin");
    } finally {
      setAdminToRemove(null);
    }
  };
  const handleDelete = async () => {
    setDeleting(true);
    try {
      const result = await deleteEvent(event.id);
      if (!result.success) {
        throw new Error(result.error || "Failed to delete album");
      }
      router.push("/admin/events");
      router.refresh();
    } catch (error) {
      logger.error("Error deleting album:", error);
      alert(error instanceof Error ? error.message : "Failed to delete album");
      setDeleting(false);
      setShowDelete(false);
    }
  };

  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const inviteLink = inviteCode
    ? `${origin}/events/${eventSlug}?invite=${inviteCode}`
    : "";
  const shareLink = `${origin}/events/${eventSlug}${
    formData.requiresInvite && inviteCode ? `?invite=${inviteCode}` : ""
  }`;

  const copy = async (text: string, which: "invite" | "qr") => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(which);
      setTimeout(() => setCopied(null), 2000);
    } catch (_error) {
      alert("Failed to copy link");
    }
  };
  const handleRegenerateInviteCode = async () => {
    setRegeneratingInvite(true);
    try {
      const result = await regenerateInviteCode(event.id);
      if (!result.success || !result.inviteCode) {
        throw new Error(result.error || "Failed to regenerate invite code");
      }
      setInviteCode(result.inviteCode);
    } catch (error) {
      logger.error("Error regenerating invite code:", error);
      alert("Failed to regenerate invite code");
    } finally {
      setRegeneratingInvite(false);
    }
  };
  const downloadQRCode = () => {
    const svg = document.getElementById("event-qr-code");
    if (!svg) return;
    const svgData = new XMLSerializer().serializeToString(svg);
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    const img = new Image();
    const logo = new Image();
    logo.crossOrigin = "anonymous";
    logo.src = "/hackclub-icon.png";
    logo.onload = () => {
      img.onload = () => {
        canvas.width = img.width;
        canvas.height = img.height;
        ctx?.drawImage(img, 0, 0);
        const logoSize = img.width * 0.25;
        const logoX = (img.width - logoSize) / 2;
        const logoY = (img.height - logoSize) / 2;
        ctx?.drawImage(logo, logoX, logoY, logoSize, logoSize);
        const pngFile = canvas.toDataURL("image/png");
        const downloadLink = document.createElement("a");
        downloadLink.download = `${eventSlug}-qrcode.png`;
        downloadLink.href = pngFile;
        downloadLink.click();
      };
      img.src = `data:image/svg+xml;base64,${btoa(svgData)}`;
    };
  };

  const inviteExtras = formData.requiresInvite ? (
    inviteCode ? (
      <div>
        <div className="mb-1.5 flex items-center justify-between">
          <span className="text-[13px] font-medium text-ink-2">
            Invite link
          </span>
          <button
            type="button"
            onClick={handleRegenerateInviteCode}
            disabled={regeneratingInvite}
            className="inline-flex items-center gap-1.5 text-xs text-ink-2 transition-colors hover:text-ink disabled:opacity-50"
          >
            {regeneratingInvite ? (
              <LoadingSpinner size="sm" />
            ) : (
              <IconRefresh size={14} stroke={1.75} />
            )}
            Regenerate
          </button>
        </div>
        <div className="flex gap-2">
          <input
            readOnly
            value={inviteLink}
            aria-label="Invite link"
            className={cn(inputClass, "flex-1 font-mono text-xs")}
          />
          <Button onClick={() => copy(inviteLink, "invite")}>
            {copied === "invite" ? (
              <IconCheck size={16} stroke={1.75} />
            ) : (
              <IconCopy size={16} stroke={1.75} />
            )}
            {copied === "invite" ? "Copied" : "Copy"}
          </Button>
        </div>
        <p className="mt-1.5 text-xs text-ink-3">
          Regenerating invalidates the old link.
        </p>
      </div>
    ) : (
      <p className="text-xs text-ink-3">
        Save this album to generate an invite link.
      </p>
    )
  ) : null;

  return (
    <FormPage>
      <FormHeader title="Edit album" description={event.name} />
      <form onSubmit={handleSubmit}>
        <EventFormFields
          data={formData}
          setData={(updater) => {
            setFormData(updater);
            setErrors({});
          }}
          errors={errors}
          folders={series}
          currentSlug={event.slug}
          inviteExtras={inviteExtras}
        />

        <FormSection
          title="Banner"
          description="A wide image shown at the top of the album."
        >
          <BannerUpload
            type="event"
            id={event.id}
            currentBannerS3Key={bannerS3Key}
            onUploadSuccess={(s3Key) => {
              setBannerS3Key(s3Key);
              refetchEventData();
            }}
            onDeleteSuccess={() => {
              setBannerS3Key(null);
              refetchEventData();
            }}
          />
        </FormSection>

        <FormSection
          title="Share"
          description={
            formData.requiresInvite
              ? "This QR code includes the invite code."
              : "Scan to open this album and start adding photos."
          }
        >
          <div className="flex flex-col gap-5 sm:flex-row">
            <div className="shrink-0 self-start rounded-ctl bg-white p-2.5">
              <QRCodeSVG
                id="event-qr-code"
                value={shareLink}
                size={160}
                level="H"
                includeMargin
                imageSettings={{
                  src: "/hackclub-icon.png",
                  height: 40,
                  width: 40,
                  excavate: true,
                }}
              />
            </div>
            <div className="min-w-0 flex-1 space-y-3">
              <div className="flex gap-2">
                <input
                  readOnly
                  value={shareLink}
                  aria-label="Album link"
                  className={cn(inputClass, "flex-1 font-mono text-xs")}
                />
                <Button onClick={() => copy(shareLink, "qr")}>
                  {copied === "qr" ? (
                    <IconCheck size={16} stroke={1.75} />
                  ) : (
                    <IconCopy size={16} stroke={1.75} />
                  )}
                  {copied === "qr" ? "Copied" : "Copy"}
                </Button>
              </div>
              <Button onClick={downloadQRCode}>
                <IconDownload size={16} stroke={1.75} />
                Download QR code
              </Button>
            </div>
          </div>
        </FormSection>

        {isGlobalAdmin || isSeriesAdmin ? (
          <FormSection
            title="Admins"
            description="People who can manage this album's settings and photos."
          >
            <AdminsPanel
              admins={admins}
              pendingAdmins={pendingAdmins}
              isGlobalAdmin={isGlobalAdmin}
              addingAdmin={addingAdmin}
              onAddUser={handleAddAdmin}
              onAddPending={handleAddPendingAdmin}
              onRemoveUser={setAdminToRemove}
              onRemovePending={handleRemovePendingAdmin}
              note="Album admins can manage settings and photos. Global admins always have full access."
            />
          </FormSection>
        ) : null}

        <DangerZone
          title="Delete album"
          description="Permanently deletes this album and every photo in it."
          action={
            <Button variant="danger" onClick={() => setShowDelete(true)}>
              Delete album
            </Button>
          }
        />

        <StickyFooter>
          <Link
            prefetch={false}
            href="/admin/events"
            className={buttonClass("ghost")}
          >
            Cancel
          </Link>
          <Button type="submit" variant="primary" disabled={loading}>
            {loading ? (
              <LoadingSpinner size="sm" label="Saving…" />
            ) : (
              "Save changes"
            )}
          </Button>
        </StickyFooter>
      </form>

      <ConfirmModal
        isOpen={adminToRemove !== null}
        onClose={() => setAdminToRemove(null)}
        onConfirm={handleRemoveAdminConfirm}
        title="Remove admin"
        message="This person will lose access to manage this album."
        confirmText="Remove admin"
        timerSeconds={0}
      />
      <ConfirmModal
        isOpen={showDelete}
        onClose={() => setShowDelete(false)}
        onConfirm={handleDelete}
        title="Delete album"
        message={`Delete "${event.name}" and every photo in it? This cannot be undone.`}
        confirmText={
          deleting ? (
            <LoadingSpinner size="sm" label="Deleting…" />
          ) : (
            "Delete album"
          )
        }
        disabled={deleting}
      />
    </FormPage>
  );
}
