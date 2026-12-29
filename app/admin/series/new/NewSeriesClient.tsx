"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { createSeries } from "@/app/actions/series";
import { FormPage, StickyFooter } from "@/components/admin/form";
import {
  type SeriesFormData,
  SeriesFormFields,
} from "@/components/admin/SeriesFormFields";
import { buttonClass } from "@/components/ui/button-class";
import { Button } from "@/components/ui/kit";
import LoadingSpinner from "@/components/ui/LoadingSpinner";
import { logger } from "@/lib/client-logger";
import { plainError } from "@/lib/plain-error";

export default function NewSeriesClient() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [problem, setProblem] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formData, setFormData] = useState<SeriesFormData>({
    name: "",
    slug: "",
    description: "",
    visibility: "auth_required",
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
      const result = await createSeries(formData);
      if (result.success && result.series) {
        router.push(`/series/${result.series.slug}`);
      } else {
        throw new Error(result.error || "Failed to create folder");
      }
    } catch (error: unknown) {
      logger.error("Error creating folder:", error);
      const message =
        error instanceof Error ? error.message : "Failed to create folder";
      setProblem(plainError(message));
    } finally {
      setLoading(false);
    }
  };
  return (
    <FormPage>
      <form onSubmit={handleSubmit}>
        <SeriesFormFields
          data={formData}
          setData={(updater) => {
            setFormData(updater);
            setErrors({});
          }}
          errors={errors}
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
            href="/admin/series"
            className={buttonClass("ghost")}
          >
            Cancel
          </Link>
          <Button type="submit" variant="primary" disabled={loading}>
            {loading ? (
              <LoadingSpinner size="sm" label="Making it" />
            ) : (
              "Make the folder"
            )}
          </Button>
        </StickyFooter>
      </form>
    </FormPage>
  );
}
