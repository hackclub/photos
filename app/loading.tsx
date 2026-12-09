import LoadingSpinner from "@/components/ui/LoadingSpinner";

export default function Loading() {
  return (
    <div className="flex min-h-[60dvh] items-center justify-center">
      <LoadingSpinner size="xl" />
    </div>
  );
}
