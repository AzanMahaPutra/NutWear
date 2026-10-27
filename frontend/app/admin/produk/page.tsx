import { AdminTopbar } from "@/features/admin/components/AdminTopbar";
import { ProductManagementView } from "@/features/admin/components/ProductManagementView";

export default function AdminProdukPage() {
  return (
    <>
      <AdminTopbar title="Manajemen Produk" />
      <ProductManagementView />
    </>
  );
}
