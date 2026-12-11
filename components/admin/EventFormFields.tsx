"use client";

import { checkSlugAvailability } from "@/app/actions/events";
import {
  Field,
  FormSection,
  SelectField,
  SlugField,
  Switch,
  slugify,
  type Visibility,
  VisibilityPicker,
} from "@/components/admin/form";
import LocationSearch from "@/components/map/LocationSearch";
import FormInput from "@/components/ui/FormInput";
import FormTextarea from "@/components/ui/FormTextarea";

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

  const text =
    (key: keyof EventFormData) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      set(key, e.target.value as never);

  return (
    <>
      <FormSection
        title="Details"
        description="The name and address people will see for this album."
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
          placeholder="Assemble 2025"
          required
          error={errors.name}
        />
        <SlugField
          prefix="/events/"
          value={data.slug}
          onChange={(value) => set("slug", value)}
          error={errors.slug}
          currentSlug={currentSlug}
          check={checkSlugAvailability}
          hint={
            autoSlug ? "Generated from the name. You can change it." : undefined
          }
        />
        <FormTextarea
          label="Description"
          name="description"
          value={data.description}
          onChange={text("description")}
          rows={3}
          placeholder="What is this album about?"
        />
        {folders.length > 0 ? (
          <Field label="Folder" htmlFor="seriesId" optional>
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
      </FormSection>

      <FormSection
        title="Date and place"
        description="Used for sorting, the map, and the album header."
      >
        <FormInput
          label="Date"
          name="eventDate"
          type="date"
          value={data.eventDate}
          onChange={text("eventDate")}
        />
        <Field label="Search for a place" htmlFor="location-search">
          <LocationSearch
            onLocationSelect={(location) =>
              setData((prev) => ({
                ...prev,
                location: location.displayName,
                locationCity: location.city,
                locationCountry: location.country,
                latitude: location.latitude.toString(),
                longitude: location.longitude.toString(),
              }))
            }
            placeholder="Search for a place..."
          />
        </Field>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FormInput
            label="City"
            name="locationCity"
            value={data.locationCity}
            onChange={text("locationCity")}
            placeholder="San Francisco"
          />
          <FormInput
            label="Country"
            name="locationCountry"
            value={data.locationCountry}
            onChange={text("locationCountry")}
            placeholder="United States"
          />
          <FormInput
            label="Latitude"
            name="latitude"
            type="number"
            step="any"
            value={data.latitude}
            onChange={text("latitude")}
            placeholder="37.7749"
          />
          <FormInput
            label="Longitude"
            name="longitude"
            type="number"
            step="any"
            value={data.longitude}
            onChange={text("longitude")}
            placeholder="-122.4194"
          />
        </div>
        <FormInput
          label="Venue"
          name="location"
          value={data.location}
          onChange={text("location")}
          placeholder="Main hall, Building A"
          helperText="Optional free-text address or venue name."
        />
      </FormSection>

      <FormSection
        title="Access"
        description="Who can see this album and who can add photos to it."
      >
        <VisibilityPicker
          value={data.visibility}
          onChange={(value) => set("visibility", value)}
        />
        <div className="pt-1">
          <Switch
            checked={data.requiresInvite}
            onChange={(next) => set("requiresInvite", next)}
            label="Invite required to join"
            description="Only people with the invite link can join and upload photos."
          />
        </div>
        {inviteExtras}
      </FormSection>
    </>
  );
}
