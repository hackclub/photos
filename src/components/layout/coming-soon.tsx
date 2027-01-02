import { StatusCard } from "@/components/ui/status-card";

export default function ComingSoon() {
  return (
    <StatusCard
      title="Coming soon..."
      description={
        <>
          <p>All the photos from Hack Club events, in one place.</p>
          <p className="mt-2">Ask Deployor if you want to know more! :)</p>
        </>
      }
    />
  );
}
