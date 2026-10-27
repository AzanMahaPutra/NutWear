import { AdminTopbar } from "@/features/admin/components/AdminTopbar";
import { CustomerManagementView } from "@/features/admin/components/CustomerManagementView";

export default function AdminPelangganPage() {
  return (
    <>
      <AdminTopbar title="Manajemen User" />
      <CustomerManagementView />
    </>
  );
}
