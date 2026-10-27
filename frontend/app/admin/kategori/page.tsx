import { AdminTopbar } from "@/features/admin/components/AdminTopbar";
import { CategoryManagementView } from "@/features/admin/components/CategoryManagementView";

export default function AdminKategoriPage() {
  return (
    <>
      <AdminTopbar title="Manajemen Kategori" />
      <CategoryManagementView />
    </>
  );
}
