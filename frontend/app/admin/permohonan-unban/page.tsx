import { AdminTopbar } from "@/features/admin/components/AdminTopbar";
import { UnbanRequestManagementView } from "@/features/admin/components/UnbanRequestManagementView";

export default function AdminPermohonanUnbanPage() {
  return (
    <>
      <AdminTopbar title="Permohonan Unban" />
      <UnbanRequestManagementView />
    </>
  );
}
