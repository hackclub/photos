import { Lost } from "@/components/ui/status-card";

export default function UserNotFound() {
  return (
    <Lost
      title="Nobody here"
      description="Either the name is wrong or their profile is private or gone."
    />
  );
}
