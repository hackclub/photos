"use client";
import { IconPencil, IconX } from "@tabler/icons-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { updateEvent } from "@/app/actions/events";
import {
  Field,
  SelectField,
  Switch,
  type Visibility,
  VisibilityPicker,
} from "@/components/admin/form";
import { buttonClass } from "@/components/ui/button-class";
import FormInput from "@/components/ui/FormInput";
import FormTextarea from "@/components/ui/FormTextarea";
import { Button } from "@/components/ui/kit";
import LoadingSpinner from "@/components/ui/LoadingSpinner";
import { logger } from "@/lib/client-logger";

interface EditEventButtonProps {
  event: {
    id: string;
    slug: string;
    name: string;
    description: string | null;
    bannerUrl: string | null;
    visibility: string;
    requiresInvite: boolean;
    eventDate: Date | null;
    seriesId: string | null;
  };
  availableSeries: Array<{
    id: string;
    name: string;
  }>;
}
export default function EditEventButton({
  event,
  availableSeries,
}: EditEventButtonProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const router = useRouter();
  const [formData, setFormData] = useState({
    name: event.name,
    description: event.description || "",
    bannerUrl: event.bannerUrl || "",
    visibility: event.visibility,
    requiresInvite: event.requiresInvite,
    eventDate: event.eventDate
      ? new Date(event.eventDate).toISOString().split("T")[0]
      : "",
    seriesId: event.seriesId || "",
  });
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      const result = await updateEvent(event.id, {
        ...formData,
        visibility: formData.visibility as Visibility,
        slug: event.slug,
        seriesId: formData.seriesId || undefined,
        eventDate: formData.eventDate || undefined,
      });
      if (result.success) {
        router.refresh();
        setIsOpen(false);
      } else {
        alert(result.error || "Failed to update album");
      }
    } catch (error) {
      logger.error("Update error:", error);
      alert("Failed to update album");
    } finally {
      setIsSaving(false);
    }
  };
  return (
    <>
      <Button onClick={() => setIsOpen(true)}>
        <IconPencil size={16} stroke={1.75} />
        Edit album
      </Button>

      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <button
            type="button"
            aria-label="Close"
            className="absolute inset-0 bg-black/70"
            onClick={() => !isSaving && setIsOpen(false)}
          />
          <div className="relative flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-line-strong bg-surface">
            <form
              onSubmit={handleSubmit}
              className="flex min-h-0 flex-1 flex-col"
            >
              <div className="flex items-center justify-between border-b border-line px-5 py-4">
                <h2 className="text-base font-semibold text-ink">Edit album</h2>
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  disabled={isSaving}
                  aria-label="Close"
                  className="inline-flex size-8 items-center justify-center rounded-full text-ink-2 transition-colors hover:bg-raised hover:text-ink disabled:opacity-50"
                >
                  <IconX size={18} stroke={1.75} />
                </button>
              </div>

              <div className="space-y-4 overflow-y-auto p-5">
                <FormInput
                  label="Name"
                  value={formData.name}
                  onChange={(e) =>
                    setFormData({ ...formData, name: e.target.value })
                  }
                  required
                />
                <FormTextarea
                  label="Description"
                  value={formData.description}
                  onChange={(e) =>
                    setFormData({ ...formData, description: e.target.value })
                  }
                  rows={3}
                  placeholder="What is this album about?"
                />
                <FormInput
                  label="Date"
                  type="date"
                  value={formData.eventDate}
                  onChange={(e) =>
                    setFormData({ ...formData, eventDate: e.target.value })
                  }
                />
                {availableSeries.length > 0 ? (
                  <Field label="Folder" htmlFor="quick-folder" optional>
                    <SelectField
                      id="quick-folder"
                      value={formData.seriesId}
                      onChange={(e) =>
                        setFormData({ ...formData, seriesId: e.target.value })
                      }
                    >
                      <option value="">No folder</option>
                      {availableSeries.map((folder) => (
                        <option key={folder.id} value={folder.id}>
                          {folder.name}
                        </option>
                      ))}
                    </SelectField>
                  </Field>
                ) : null}
                <Field label="Visibility">
                  <VisibilityPicker
                    value={formData.visibility as Visibility}
                    onChange={(visibility) =>
                      setFormData({ ...formData, visibility })
                    }
                  />
                </Field>
                <Switch
                  checked={formData.requiresInvite}
                  onChange={(requiresInvite) =>
                    setFormData({ ...formData, requiresInvite })
                  }
                  label="Invite required to join"
                  description="Only people with the invite link can join and upload."
                />
                <p className="text-xs text-ink-3">
                  Banner, location and admins are in the{" "}
                  <Link
                    prefetch={false}
                    href={`/admin/events/${event.id}/edit`}
                    className="text-ink-2 underline underline-offset-2 hover:text-ink"
                  >
                    full album settings
                  </Link>
                  .
                </p>
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-line px-5 py-3">
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  disabled={isSaving}
                  className={buttonClass("ghost")}
                >
                  Cancel
                </button>
                <Button type="submit" variant="primary" disabled={isSaving}>
                  {isSaving ? (
                    <LoadingSpinner size="sm" label="Saving…" />
                  ) : (
                    "Save changes"
                  )}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
