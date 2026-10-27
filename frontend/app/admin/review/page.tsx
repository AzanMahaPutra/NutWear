import { AdminTopbar } from "@/features/admin/components/AdminTopbar";
import { ReviewManagementView } from "@/features/admin/components/ReviewManagementView";

export default function AdminReviewPage() {
  return (
    <>
      <AdminTopbar title="Manajemen Review" />
      <ReviewManagementView />
    </>
  );
}
