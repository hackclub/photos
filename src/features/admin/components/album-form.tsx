"use client";

import {
  IconCheck,
  IconCopy,
  IconDownload,
  IconRefresh,
} from "@tabler/icons-react";
import { QRCodeCanvas } from "qrcode.react";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input, Problem, Select, Switch } from "@/components/ui/field";
import type { AdminsOf } from "@/features/admin/queries";
import {
  createEvent,
  deleteEvent,
  regenerateInviteCode,
  updateEvent,
} from "@/features/albums/actions";
import { PlacePicker } from "@/features/map/components/place-picker";
import { TinyMap } from "@/features/map/components/tiny-map";
import { BannerUpload } from "@/features/uploads/components/banner-upload";
import { useAction } from "@/hooks/use-action";
import { useCopy } from "@/hooks/use-copy";
import { useForm } from "@/hooks/use-form";
import { APP_URL } from "@/lib/constants";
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

export type AlbumValues = Basics & {
  seriesId: string;
  requiresInvite: boolean;
  /** YYYY-MM-DD */
  eventDate: string;
  location: string;
  locationCity: string;
  locationCountry: string;
  latitude: number | null;
  longitude: number | null;
};
export type SavedAlbum = {
  id: string;
  values: AlbumValues;
  banner: string | null;
  inviteCode: string | null;
  /** For people who may pick them. */
  admins: AdminsOf | null;
};

const NOWHERE = {
  location: "",
  locationCity: "",
  locationCountry: "",
  latitude: null,
  longitude: null,
};
const BLANK: AlbumValues = {
  ...NOWHERE,
  name: "",
  slug: "",
  description: "",
  visibility: "auth_required",
  seriesId: "",
  requiresInvite: false,
  eventDate: "",
};

/** "Tokyo Tower, Tokyo, Japan", without saying Tokyo twice. */
function describePlace(values: AlbumValues) {
  const { location, locationCity, locationCountry } = values;
  const city = [locationCity, locationCountry].filter(Boolean).join(", ");
  return location && city && !city.startsWith(location)
    ? `${location}, ${city}`
    : city || location;
}

/** Makes an album, or changes one. */
export function AlbumForm({
  album,
  folders,
}: {
  album?: SavedAlbum;
  folders: { id: string; name: string }[];
}) {
  const form = useForm(album?.values ?? BLANK);
  const { values, set, bind } = form;
  const { latitude, longitude } = values;
  const [save, { pending, error }] = useSave("event", values, (now) => {
    const input = {
      ...now,
      seriesId: now.seriesId || null,
      eventDate: now.eventDate || null,
    };
    return album ? updateEvent(album.id, input) : createEvent(input);
  });

  return (
    <FormPage
      kind="event"
      banner={
        album ? (
          <BannerUpload kind="event" id={album.id} banner={album.banner} />
        ) : null
      }
      save={album ? "Save" : "Make the album"}
      saving={pending && (album ? "Saving…" : "Making it")}
      error={error}
      onSave={save}
    >
      <BasicFields
        kind="event"
        values={values}
        savedSlug={album?.values.slug}
        onChange={set}
      />
      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <Field label="When">
          <Input type="date" {...bind("eventDate")} />
        </Field>
        {folders.length > 0 ? (
          <Field label="Folder">
            <Select {...bind("seriesId")}>
              <option value="">No folder</option>
              {folders.map((folder) => (
                <option key={folder.id} value={folder.id}>
                  {folder.name}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}
        <div className="sm:col-span-2">
          <p className="mb-1.5 text-[15px] font-bold text-ink">Where</p>
          <PlacePicker
            value={describePlace(values)}
            onClear={() => set(NOWHERE)}
            onPick={(place) =>
              set({
                location: place.name,
                locationCity: place.city,
                locationCountry: place.country,
                latitude: place.lat,
                longitude: place.lng,
              })
            }
          />
          {latitude !== null && longitude !== null ? (
            <div className="animate-rise relative mt-2 h-44 w-full overflow-hidden rounded-panel bg-raised">
              <TinyMap lat={latitude} lng={longitude} />
            </div>
          ) : null}
        </div>
      </div>
      <FormSection title="Who can see it?">
        <VisibilityField
          value={values.visibility}
          onChange={(visibility) => set({ visibility })}
        />
        <Switch
          label="Invite only"
          hint="You need the invite link to join and add photos."
          checked={values.requiresInvite}
          onChange={(requiresInvite) => set({ requiresInvite })}
        />
      </FormSection>
      {album ? (
        <>
          <ShareSection album={album} requiresInvite={values.requiresInvite} />
          {album.admins ? (
            <FormSection title="Admins">
              <AdminsField kind="event" id={album.id} {...album.admins} />
            </FormSection>
          ) : null}
          <DeleteSection
            kind="event"
            name={album.values.name}
            note="And every photo in it, for everyone."
            warning="and every photo in it are gone for good."
            onDelete={() => deleteEvent(album.id)}
          />
        </>
      ) : null}
    </FormPage>
  );
}

const LOGO = {
  src: "/hackclub-icon.png",
  height: 160,
  width: 160,
  excavate: true,
};

/** The link, and a code to print. With the invite in it, if it takes one. */
function ShareSection({
  album,
  requiresInvite,
}: {
  album: SavedAlbum;
  requiresInvite: boolean;
}) {
  const [inviteCode, setInviteCode] = useState(album.inviteCode);
  const [renew, renewing] = useAction(regenerateInviteCode, {
    onSuccess: (result) => setInviteCode(result.inviteCode),
  });
  const [copied, copy] = useCopy();
  const code = useRef<HTMLCanvasElement>(null);
  const { slug } = album.values;
  const invite = requiresInvite && inviteCode ? `?invite=${inviteCode}` : "";
  const link = `${APP_URL}/events/${slug}${invite}`;

  const downloadCode = () => {
    const file = document.createElement("a");
    file.download = `${slug}-qrcode.png`;
    file.href = code.current?.toDataURL("image/png") ?? "";
    file.click();
  };
  return (
    <FormSection title="Share">
      <div className="flex flex-col gap-5 sm:flex-row">
        <QRCodeCanvas
          ref={code}
          value={link}
          // Drawn big enough to print.
          size={640}
          level="H"
          marginSize={2}
          imageSettings={LOGO}
          className="shrink-0 rounded-ctl"
          style={{ width: 180, height: 180 }}
        />
        <div className="min-w-0 flex-1 space-y-3">
          <div className="flex items-center gap-2">
            <Input
              readOnly
              value={link}
              aria-label={invite ? "Invite link" : "Album link"}
              className="font-mono text-xs sm:text-xs"
            />
            <Button onClick={() => copy(link)}>
              {copied ? (
                <IconCheck size={16} stroke={2} />
              ) : (
                <IconCopy size={16} stroke={2} />
              )}
              {copied ? "Copied" : "Copy"}
            </Button>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button onClick={downloadCode}>
              <IconDownload size={16} stroke={2} />
              Download QR code
            </Button>
            {invite ? (
              <Button
                variant="ghost"
                onClick={() => renew(album.id)}
                pending={renewing.pending && "One sec"}
              >
                <IconRefresh size={16} stroke={2} />
                New link
              </Button>
            ) : null}
          </div>
          {requiresInvite ? (
            <p className="text-[13px] text-ink-2">
              {invite
                ? "The old one stops working if you make a new one."
                : "You get the invite link once you save."}
            </p>
          ) : null}
          <Problem>{renewing.error}</Problem>
        </div>
      </div>
    </FormSection>
  );
}
