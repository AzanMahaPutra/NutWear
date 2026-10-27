import { AdminTopbar } from "@/features/admin/components/AdminTopbar";
import { BannerManagementView } from "@/features/admin/components/BannerManagementView";

export default function AdminBannerPage() {
  return (
    <>
      <AdminTopbar title="Manajemen Banner" />
      <BannerManagementView />
    </>
  );
}
