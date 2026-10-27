import { AdminTopbar } from "@/features/admin/components/AdminTopbar";
import { OrderManagementView } from "@/features/admin/components/OrderManagementView";

export default function AdminPesananPage() {
  return (
    <>
      <AdminTopbar title="Manajemen Pesanan" />
      <OrderManagementView />
    </>
  );
}
