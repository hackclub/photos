import { Button } from "@/components/ui/button";
import { LiveFeed } from "@/features/signage/components/live-feed";
import { Setup } from "@/features/signage/components/setup";

export default async function LiveFeedPage({
  searchParams,
}: PageProps<"/sign/feed">) {
  const { start } = await searchParams;
  if (start === "true") return <LiveFeed />;
  return (
    <Setup title="Live feed">
      <p className="pb-3 text-center text-lg text-ink-2">
        Shows the newest photo as soon as it's uploaded.
      </p>
      <Button type="submit" variant="primary" size="lg" className="w-full">
        Start live feed
      </Button>
    </Setup>
  );
}
