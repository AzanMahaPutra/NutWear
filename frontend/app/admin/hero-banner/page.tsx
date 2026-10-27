import { AdminTopbar } from "@/features/admin/components/AdminTopbar";
import { HeroBannerManagementView } from "@/features/admin/components/HeroBannerManagementView";

export default function AdminHeroBannerPage() {
  return (
    <>
      <AdminTopbar title="Manajemen Hero Banner" />
      <HeroBannerManagementView />
    </>
  );
}
