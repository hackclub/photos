"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  addPendingSeriesAdminBySlackId,
  addSeriesAdmin,
  getSeriesAdmins,
  removePendingSeriesAdminBySlackId,
  removeSeriesAdmin,
} from "@/app/actions/admins";
import { deleteSeries, getSeries, updateSeries } from "@/app/actions/series";
import { AdminsPanel } from "@/components/admin/AdminsPanel";
import {
  DangerZone,
  FormPage,
  FormSection,
  StickyFooter,
} from "@/components/admin/form";
import {
  type SeriesFormData,
  SeriesFormFields,
} from "@/components/admin/SeriesFormFields";
import BannerUpload from "@/components/media/BannerUpload";
import { buttonClass } from "@/components/ui/button-class";
import ConfirmModal from "@/components/ui/ConfirmModal";
import { Button } from "@/components/ui/kit";
import LoadingSpinner from "@/components/ui/LoadingSpinner";
import { logger } from "@/lib/client-logger";
import type { series, seriesAdmins } from "@/lib/db/schema";
import { plainError } from "@/lib/plain-error";
import type { PublicUser } from "@/lib/user-display";

interface EditSeriesClientProps {
  series: typeof series.$inferSelect;
  initialAdmins: (typeof seriesAdmins.$inferSelect & {
    user: PublicUser;
  })[];
  initialPendingAdmins?: {
    id: string;
    slackId: string;
    grantedAt: Date;
  }[];
  isGlobalAdmin: boolean;
}
export default function EditSeriesClient({
  series,
  initialAdmins,
  initialPendingAdmins = [],
  isGlobalAdmin,
}: EditSeriesClientProps) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [problem, setProblem] = useState("");
  const [admins, setAdmins] =
    useState<
      (typeof seriesAdmins.$inferSelect & {
        user: PublicUser;
      })[]
    >(initialAdmins);
  const [pendingAdmins, setPendingAdmins] = useState(initialPendingAdmins);
  const [addingAdmin, setAddingAdmin] = useState(false);
  const [bannerS3Key, setBannerS3Key] = useState<string | null>(
    series.bannerS3Key || null,
  );
  const [adminToRemove, setAdminToRemove] = useState<string | null>(null);
  const [showDelete, setShowDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formData, setFormData] = useState<SeriesFormData>({
    name: series.name || "",
    slug: series.slug || "",
    description: series.description || "",
    visibility: series.visibility || "auth_required",
  });
  const validateForm = () => {
    const newErrors: Record<string, string> = {};
    if (!formData.name.trim()) {
      newErrors.name = "It needs a name.";
    }
    if (!formData.slug.trim()) {
      newErrors.slug = "It needs a link.";
    } else if (!/^[a-z0-9-]+$/.test(formData.slug)) {
      newErrors.slug = "Only letters, numbers and dashes.";
    }
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateForm()) {
      return;
    }
    setLoading(true);
    setProblem("");
    try {
      const result = await updateSeries(series.id, formData);
      if (result.success && result.series) {
        router.push(`/series/${result.series.slug}`);
      } else {
        throw new Error(result.error || "Failed to update folder");
      }
    } catch (error: unknown) {
      logger.error("Error updating folder:", error);
      const message =
        error instanceof Error ? error.message : "Failed to update folder";
      setProblem(plainError(message));
    } finally {
      setLoading(false);
    }
  };
  const refetchSeriesData = async () => {
    try {
      const result = await getSeries(series.id);
      if (result.success && result.series) {
        setBannerS3Key(result.series.bannerS3Key || null);
      }
    } catch (error) {
      logger.error("Error refetching folder:", error);
    }
  };
  const reloadAdmins = async () => {
    const adminsResult = await getSeriesAdmins(series.id);
    if (adminsResult.success) {
      setAdmins(adminsResult.admins || []);
      setPendingAdmins(adminsResult.pendingAdmins || []);
    }
  };
  const handleAddAdmin = async (user: { id: string; name: string }) => {
    setAddingAdmin(true);
    try {
      const result = await addSeriesAdmin(series.id, user.id);
      if (!result.success) {
        throw new Error(result.error || "Failed to add admin");
      }
      await reloadAdmins();
    } catch (error: unknown) {
      setProblem(
        plainError(
          error instanceof Error ? error.message : "An error occurred",
        ),
      );
    } finally {
      setAddingAdmin(false);
    }
  };
  const handleAddPendingAdmin = async (slackId: string) => {
    try {
      const result = await addPendingSeriesAdminBySlackId(series.id, slackId);
      if (!result.success) {
        throw new Error(result.error || "Failed to add pending admin");
      }
      await reloadAdmins();
      return true;
    } catch (error: unknown) {
      setProblem(
        plainError(
          error instanceof Error ? error.message : "An error occurred",
        ),
      );
      return false;
    }
  };
  const handleRemovePendingAdmin = async (slackId: string) => {
    try {
      const result = await removePendingSeriesAdminBySlackId(
        series.id,
        slackId,
      );
      if (!result.success) {
        throw new Error(result.error || "Failed to remove pending admin");
      }
      setPendingAdmins((current) =>
        current.filter((admin) => admin.slackId !== slackId),
      );
    } catch (error: unknown) {
      setProblem(
        plainError(
          error instanceof Error ? error.message : "An error occurred",
        ),
      );
    }
  };
  const handleRemoveAdminConfirm = async () => {
    if (!adminToRemove) return;
    try {
      const result = await removeSeriesAdmin(series.id, adminToRemove);
      if (!result.success)
        throw new Error(result.error || "Failed to remove admin");
      setAdmins(admins.filter((a) => a.userId !== adminToRemove));
    } catch (error) {
      logger.error("Error removing admin:", error);
      setProblem(plainError("Failed to remove admin"));
    } finally {
      setAdminToRemove(null);
    }
  };
  const handleDelete = async () => {
    setDeleting(true);
    try {
      const result = await deleteSeries(series.id);
      if (!result.success) {
        throw new Error(result.error || "Failed to delete folder");
      }
      router.push("/admin/series");
      router.refresh();
    } catch (error) {
      logger.error("Error deleting folder:", error);
      setProblem(
        plainError(
          error instanceof Error ? error.message : "Failed to delete folder",
        ),
      );
      setDeleting(false);
      setShowDelete(false);
    }
  };
  return (
    <FormPage>
      <form onSubmit={handleSubmit}>
        <BannerUpload
          type="series"
          id={series.id}
          currentBannerS3Key={bannerS3Key}
          onUploadSuccess={(s3Key) => {
            setBannerS3Key(s3Key);
            refetchSeriesData();
          }}
          onDeleteSuccess={() => {
            setBannerS3Key(null);
            refetchSeriesData();
          }}
        />
        <SeriesFormFields
          data={formData}
          setData={(updater) => {
            setFormData(updater);
            setErrors({});
          }}
          errors={errors}
          currentSlug={series.slug}
        />

        <FormSection title="Albums">
          <div>
            <Link
              prefetch={false}
              href={`/admin/series/${series.id}/bulk-create`}
              className={buttonClass("secondary")}
            >
              Add a bunch at once
            </Link>
          </div>
        </FormSection>

        <FormSection title="Admins">
          <AdminsPanel
            admins={admins}
            pendingAdmins={pendingAdmins}
            isGlobalAdmin={isGlobalAdmin}
            addingAdmin={addingAdmin}
            onAddUser={handleAddAdmin}
            onAddPending={handleAddPendingAdmin}
            onRemoveUser={setAdminToRemove}
            onRemovePending={handleRemovePendingAdmin}
          />
        </FormSection>

        {isGlobalAdmin ? (
          <DangerZone
            title="Delete folder"
            description="The albums in it stay."
            action={
              <Button variant="danger" onClick={() => setShowDelete(true)}>
                Delete folder
              </Button>
            }
          />
        ) : null}

        <StickyFooter>
          {problem ? (
            <p role="alert" className="mr-auto text-sm text-danger">
              {problem}
            </p>
          ) : null}
          <Link
            prefetch={false}
            href="/admin/series"
            className={buttonClass("ghost")}
          >
            Cancel
          </Link>
          <Button type="submit" variant="primary" disabled={loading}>
            {loading ? <LoadingSpinner size="sm" label="Saving…" /> : "Save"}
          </Button>
        </StickyFooter>
      </form>

      <ConfirmModal
        isOpen={adminToRemove !== null}
        onClose={() => setAdminToRemove(null)}
        onConfirm={handleRemoveAdminConfirm}
        title="Remove this admin?"
        message="They can't change this folder anymore."
        confirmText="Remove"
        timerSeconds={0}
      />
      <ConfirmModal
        isOpen={showDelete}
        onClose={() => setShowDelete(false)}
        onConfirm={handleDelete}
        title="Delete this folder?"
        message={`"${series.name}" is gone for good. Its albums stay.`}
        confirmText={
          deleting ? (
            <LoadingSpinner size="sm" label="Deleting…" />
          ) : (
            "Delete folder"
          )
        }
        disabled={deleting}
      />
    </FormPage>
  );
}
