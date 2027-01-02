import { AdminPage } from "@/features/admin/components/admin-page";
import { getBlurRequests } from "@/features/admin/queries";
import { BlurReview } from "@/features/blur/components/blur-review";
import { requireAdmin } from "@/server/auth/guards";

export default async function BlurRequestsPage() {
  await requireAdmin("/admin/blur-requests");
  return (
    <AdminPage
      title="Blur requests"
      description="People who don't want to be recognised in a photo."
    >
      <BlurReview requests={await getBlurRequests()} />
    </AdminPage>
  );
}
