"use client";

import { ButtonLink } from "@/components/ui/button";
import type { AdminsOf } from "@/features/admin/queries";
import {
  createSeries,
  deleteSeries,
  updateSeries,
} from "@/features/albums/actions";
import { BannerUpload } from "@/features/uploads/components/banner-upload";
import { useForm } from "@/hooks/use-form";
import { AdminsField } from "./admins-field";
import {
  BasicFields,
  type Basics,
  DeleteSection,
  FormPage,
  FormSection,
  useSave,
  VisibilityField,
} from "./form-parts";

export type SavedFolder = Basics & {
  id: string;
  banner: string | null;
  admins: AdminsOf;
  canDelete: boolean;
};

const BLANK: Basics = {
  name: "",
  slug: "",
  description: "",
  visibility: "auth_required",
};

/** Makes a folder, or changes one. */
export function FolderForm({ folder }: { folder?: SavedFolder }) {
  const { name, slug, description, visibility } = folder ?? BLANK;
  const form = useForm<Basics>({ name, slug, description, visibility });
  const [save, { pending, error }] = useSave("series", form.values, (values) =>
    folder ? updateSeries(folder.id, values) : createSeries(values),
  );
  return (
    <FormPage
      kind="series"
      banner={
        folder ? (
          <BannerUpload kind="series" id={folder.id} banner={folder.banner} />
        ) : null
      }
      save={folder ? "Save" : "Make the folder"}
      saving={pending && (folder ? "Saving…" : "Making it")}
      error={error}
      onSave={save}
    >
      <BasicFields
        kind="series"
        values={form.values}
        savedSlug={folder?.slug}
        onChange={form.set}
      />
      <FormSection title="Who can see it?">
        <VisibilityField
          value={form.values.visibility}
          onChange={(next) => form.set({ visibility: next })}
        />
        <p className="text-sm text-ink-2">
          Every album has its own setting too.
        </p>
      </FormSection>
      {folder ? (
        <>
          <FormSection title="Albums">
            <ButtonLink href={`/admin/series/${folder.id}/bulk-create`}>
              Add a bunch at once
            </ButtonLink>
          </FormSection>
          <FormSection title="Admins">
            <AdminsField kind="series" id={folder.id} {...folder.admins} />
          </FormSection>
          {folder.canDelete ? (
            <DeleteSection
              kind="series"
              name={folder.name}
              note="The albums in it stay."
              warning="is gone for good. Its albums stay."
              onDelete={() => deleteSeries(folder.id)}
            />
          ) : null}
        </>
      ) : null}
    </FormPage>
  );
}
