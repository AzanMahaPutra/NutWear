import { AdminTopbar } from "@/features/admin/components/AdminTopbar";
import { DashboardView } from "@/features/admin/components/DashboardView";

export default function AdminDashboardPage() {
  return (
    <>
      <AdminTopbar title="Dashboard" />
      <DashboardView />
    </>
  );
}
