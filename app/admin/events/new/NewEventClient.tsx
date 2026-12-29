"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { createEvent } from "@/app/actions/events";
import {
  type EventFormData,
  EventFormFields,
} from "@/components/admin/EventFormFields";
import { FormPage, StickyFooter } from "@/components/admin/form";
import { buttonClass } from "@/components/ui/button-class";
import { Button } from "@/components/ui/kit";
import LoadingSpinner from "@/components/ui/LoadingSpinner";
import { logger } from "@/lib/client-logger";
import { plainError } from "@/lib/plain-error";

interface NewEventClientProps {
  allowedSeries: {
    id: string;
    name: string;
  }[];
}
export default function NewEventClient({ allowedSeries }: NewEventClientProps) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [problem, setProblem] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formData, setFormData] = useState<EventFormData>({
    name: "",
    slug: "",
    description: "",
    seriesId: "",
    visibility: "auth_required",
    requiresInvite: false,
    eventDate: "",
    location: "",
    locationCity: "",
    locationCountry: "",
    latitude: "",
    longitude: "",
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
      const result = await createEvent(formData);
      if (result.success && result.event) {
        router.push(`/events/${result.event.slug}`);
      } else {
        throw new Error(result.error || "Failed to create album");
      }
    } catch (error: unknown) {
      logger.error("Error creating album:", error);
      const message =
        error instanceof Error ? error.message : "Failed to create album";
      setProblem(plainError(message));
    } finally {
      setLoading(false);
    }
  };
  return (
    <FormPage>
      <form onSubmit={handleSubmit}>
        <EventFormFields
          data={formData}
          setData={(updater) => {
            setFormData(updater);
            setErrors({});
          }}
          errors={errors}
          folders={allowedSeries}
          autoSlug
        />
        <StickyFooter>
          {problem ? (
            <p role="alert" className="mr-auto text-sm text-danger">
              {problem}
            </p>
          ) : null}
          <Link
            prefetch={false}
            href="/admin/events"
            className={buttonClass("ghost")}
          >
            Cancel
          </Link>
          <Button type="submit" variant="primary" disabled={loading}>
            {loading ? (
              <LoadingSpinner size="sm" label="Making it" />
            ) : (
              "Make the album"
            )}
          </Button>
        </StickyFooter>
      </form>
    </FormPage>
  );
}
