"use client";

import { checkSeriesSlugAvailability } from "@/app/actions/series";
import {
  FormSection,
  SlugField,
  TitleFields,
  type Visibility,
  VisibilityPicker,
} from "@/components/admin/form";
import { slugify } from "@/lib/slug";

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
      <TitleFields
        name={data.name}
        description={data.description}
        placeholder="Folder name"
        error={errors.name}
        onName={(value) =>
          setData((prev) => ({
            ...prev,
            name: value,
            // Follows the name until you write your own.
            slug:
              autoSlug && prev.slug === slugify(prev.name)
                ? slugify(value)
                : prev.slug,
          }))
        }
        onDescription={(description) =>
          setData((prev) => ({ ...prev, description }))
        }
      >
        <SlugField
          prefix="/series/"
          value={data.slug}
          onChange={(slug) => setData((prev) => ({ ...prev, slug }))}
          error={errors.slug}
          currentSlug={currentSlug}
          check={checkSeriesSlugAvailability}
        />
      </TitleFields>

      <FormSection title="Who can see it?">
        <VisibilityPicker
          value={data.visibility}
          onChange={(visibility) =>
            setData((prev) => ({ ...prev, visibility }))
          }
        />
        <p className="text-sm text-ink-2">
          Every album has its own setting too.
        </p>
      </FormSection>
    </>
  );
}
