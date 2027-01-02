import LoadingSpinner from "@/components/ui/loading-spinner";

export default function Loading() {
  return (
    <div className="flex min-h-[60dvh] items-center justify-center">
      <LoadingSpinner size="xl" />
    </div>
  );
}
