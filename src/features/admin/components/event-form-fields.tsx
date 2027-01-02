"use client";

import { checkSlugAvailability } from "@/features/albums/event-actions";
import {
  Field,
  FormSection,
  SelectField,
  SlugField,
  Switch,
  TitleFields,
  type Visibility,
  VisibilityPicker,
} from "./form";
import LocationSearch from "@/features/map/components/location-search";
import TinyMap from "@/features/map/components/tiny-map";
import FormInput from "@/components/ui/form-input";
import { slugify } from "@/lib/slug";

export interface EventFormData {
  name: string;
  slug: string;
  description: string;
  seriesId: string;
  visibility: Visibility;
  requiresInvite: boolean;
  eventDate: string;
  location: string;
  locationCity: string;
  locationCountry: string;
  latitude: string;
  longitude: string;
}

/**
 * Field sections shared by the "New album" and "Edit album" forms.
 * `children` renders inside the Access section (invite link controls).
 */
export function EventFormFields({
  data,
  setData,
  errors,
  folders,
  autoSlug,
  currentSlug,
  inviteExtras,
}: {
  data: EventFormData;
  setData: (updater: (prev: EventFormData) => EventFormData) => void;
  errors: Record<string, string>;
  folders: { id: string; name: string }[];
  /** Derive the slug from the name while typing (create form). */
  autoSlug?: boolean;
  currentSlug?: string;
  inviteExtras?: React.ReactNode;
}) {
  const set = <K extends keyof EventFormData>(
    key: K,
    value: EventFormData[K],
  ) => setData((prev) => ({ ...prev, [key]: value }));

  const place = [data.locationCity, data.locationCountry]
    .filter(Boolean)
    .join(", ");
  const [lat, lng] = [Number(data.latitude), Number(data.longitude)];
  const pinned = data.latitude !== "" && data.longitude !== "";

  return (
    <>
      <TitleFields
        name={data.name}
        description={data.description}
        placeholder="Album name"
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
        onDescription={(value) => set("description", value)}
      >
        <SlugField
          prefix="/events/"
          value={data.slug}
          onChange={(value) => set("slug", value)}
          error={errors.slug}
          currentSlug={currentSlug}
          check={checkSlugAvailability}
        />
      </TitleFields>

      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <FormInput
          label="When"
          name="eventDate"
          type="date"
          value={data.eventDate}
          onChange={(e) => set("eventDate", e.target.value)}
        />
        {folders.length > 0 ? (
          <Field label="Folder" htmlFor="seriesId">
            <SelectField
              id="seriesId"
              name="seriesId"
              value={data.seriesId}
              onChange={(e) => set("seriesId", e.target.value)}
            >
              <option value="">No folder</option>
              {folders.map((folder) => (
                <option key={folder.id} value={folder.id}>
                  {folder.name}
                </option>
              ))}
            </SelectField>
          </Field>
        ) : null}
        <div className="sm:col-span-2">
          <Field label="Where" htmlFor="place">
            <LocationSearch
              id="place"
              value={
                data.location && place && !place.startsWith(data.location)
                  ? `${data.location}, ${place}`
                  : place || data.location
              }
              placeholder="A city, a school, an address"
              onLocationSelect={(found) =>
                setData((prev) => ({
                  ...prev,
                  location: found.displayName,
                  locationCity: found.city,
                  locationCountry: found.country,
                  latitude: String(found.latitude),
                  longitude: String(found.longitude),
                }))
              }
              onClear={() =>
                setData((prev) => ({
                  ...prev,
                  location: "",
                  locationCity: "",
                  locationCountry: "",
                  latitude: "",
                  longitude: "",
                }))
              }
            />
          </Field>
          {pinned && Number.isFinite(lat) && Number.isFinite(lng) ? (
            <div className="animate-rise relative mt-2 h-44 w-full overflow-hidden rounded-panel bg-raised">
              <TinyMap lat={lat} lng={lng} />
            </div>
          ) : null}
        </div>
      </div>

      <FormSection title="Who can see it?">
        <VisibilityPicker
          value={data.visibility}
          onChange={(value) => set("visibility", value)}
        />
        <Switch
          checked={data.requiresInvite}
          onChange={(next) => set("requiresInvite", next)}
          label="Invite only"
          description="You need the invite link to join and add photos."
        />
        {inviteExtras}
      </FormSection>
    </>
  );
}
