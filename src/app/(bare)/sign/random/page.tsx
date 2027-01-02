import { IconPlayerPlayFilled } from "@tabler/icons-react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Switch } from "@/components/ui/field";
import { Setup } from "@/features/signage/components/setup";
import { Slideshow } from "@/features/signage/components/slideshow";
import { signageQueries } from "@/features/signage/queries";
import { getViewer } from "@/server/auth/viewer";

const source = z.guid().optional().catch(undefined);
const options = z.object({
  start: z.stringbool().catch(false),
  interval: z.coerce.number().min(3).max(3600).catch(10),
  seriesId: source,
  eventId: source,
  fitToScreen: z
    .union([z.literal("on"), z.stringbool()])
    .transform(Boolean)
    .catch(false),
});

export default async function SlideshowPage({
  searchParams,
}: PageProps<"/sign/random">) {
  const { start, interval, fitToScreen, ...from } = options.parse(
    await searchParams,
  );
  if (start) {
    return <Slideshow seconds={interval} fill={fitToScreen} {...from} />;
  }
  const { folders, albums } = await signageQueries.slideSources.run(
    await getViewer(),
    undefined,
  );
  const loose = albums.filter((album) => !album.seriesId);
  const choices = (list: { id: string; name: string }[]) =>
    list.map(({ id, name }) => (
      <option key={id} value={id}>
        {name}
      </option>
    ));
  return (
    <Setup title="Slideshow">
      <Field label="Seconds per photo">
        <Input type="number" name="interval" min={3} defaultValue={interval} />
      </Field>
      <Field label="Folder">
        <Select name="seriesId" defaultValue={from.seriesId ?? ""}>
          <option value="">All folders</option>
          {choices(folders)}
        </Select>
      </Field>
      <Field label="Album">
        <Select name="eventId" defaultValue={from.eventId ?? ""}>
          <option value="">All albums</option>
          {folders.map((folder) => (
            <optgroup key={folder.id} label={folder.name}>
              {choices(albums.filter((album) => album.seriesId === folder.id))}
            </optgroup>
          ))}
          {choices(loose)}
        </Select>
      </Field>
      <Switch
        name="fitToScreen"
        label="Fill the screen"
        hint="Crops photos."
        defaultChecked={fitToScreen}
      />
      <Button type="submit" variant="primary" size="lg" className="w-full">
        <IconPlayerPlayFilled size={20} />
        Start slideshow
      </Button>
    </Setup>
  );
}
