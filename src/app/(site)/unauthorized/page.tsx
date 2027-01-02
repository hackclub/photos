import { Lost } from "@/components/ui/status-card";

export default function UnauthorizedPage() {
  return (
    <Lost
      title="You can't go in here"
      description="Ask whoever sent you the link to let you in."
    />
  );
}
