import { AdminTopbar } from "@/features/admin/components/AdminTopbar";
import { InventoryStockView } from "@/features/admin/components/InventoryStockView";

export default function AdminInventoryStokPage() {
  return (
    <>
      <AdminTopbar title="Inventory Stock" />
      <InventoryStockView />
    </>
  );
}
