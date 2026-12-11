"use client";

import { checkSeriesSlugAvailability } from "@/app/actions/series";
import {
  FormSection,
  SlugField,
  slugify,
  type Visibility,
  VisibilityPicker,
} from "@/components/admin/form";
import FormInput from "@/components/ui/FormInput";
import FormTextarea from "@/components/ui/FormTextarea";

export interface SeriesFormData {
  name: string;
  slug: string;
  description: string;
  visibility: Visibility;
}

/** Field sections shared by the "New folder" and "Edit folder" forms. */
export function SeriesFormFields({
  data,
  setData,
  errors,
  autoSlug,
  currentSlug,
}: {
  data: SeriesFormData;
  setData: (updater: (prev: SeriesFormData) => SeriesFormData) => void;
  errors: Record<string, string>;
  autoSlug?: boolean;
  currentSlug?: string;
}) {
  return (
    <>
      <FormSection
        title="Details"
        description="A folder groups related albums together."
      >
        <FormInput
          label="Name"
          name="name"
          value={data.name}
          onChange={(e) => {
            const value = e.target.value;
            setData((prev) => ({
              ...prev,
              name: value,
              slug: autoSlug ? slugify(value) : prev.slug,
            }));
          }}
          required
          placeholder="Daydream 2025"
          error={errors.name}
        />
        <SlugField
          prefix="/series/"
          value={data.slug}
          onChange={(value) => setData((prev) => ({ ...prev, slug: value }))}
          error={errors.slug}
          currentSlug={currentSlug}
          check={checkSeriesSlugAvailability}
          hint={
            autoSlug ? "Generated from the name. You can change it." : undefined
          }
        />
        <FormTextarea
          label="Description"
          name="description"
          value={data.description}
          onChange={(e) =>
            setData((prev) => ({ ...prev, description: e.target.value }))
          }
          rows={3}
          placeholder="What is this folder about?"
        />
      </FormSection>

      <FormSection
        title="Access"
        description="Who can see this folder. Each album sets its own access too."
      >
        <VisibilityPicker
          value={data.visibility}
          onChange={(visibility) =>
            setData((prev) => ({ ...prev, visibility }))
          }
        />
      </FormSection>
    </>
  );
}
