import { Lost } from "@/components/ui/status-card";

export default function NotFound() {
  return (
    <Lost
      title="Nothing here"
      description="It got deleted, it moved, or it's private."
    />
  );
}
