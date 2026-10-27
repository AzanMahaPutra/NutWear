import { apiClient } from "@/lib/apiClient";
import { ApiResponse } from "@/lib/apiTypes";

// UPDATE — Pengajuan Unban: status permohonan ("menunggu" | "disetujui" | "ditolak").
export type UnbanRequestStatus = "menunggu" | "disetujui" | "ditolak";

export interface UnbanRequest {
  id: string;
  userId: string;
  namaUser: string | null;
  email: string | null;
  bannedReason: string | null;
  requestReason: string;
  status: UnbanRequestStatus;
  createdAt: string;
  processedAt: string | null;
}

export interface UnbanRequestListMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

/**
 * Service Pengajuan Unban — dipakai user yang dibanned (ProfileView) untuk
 * mengajukan permohonan, dan Admin (halaman "Permohonan Unban") untuk
 * menyetujui/menolak.
 */
export const unbanRequestService = {
  // --- Customer ---
  async submit(requestReason: string) {
    const { data } = await apiClient.post<ApiResponse<UnbanRequest>>("/unban-requests", { requestReason });
    return data.data;
  },

  /** Permohonan terbaru milik user yang sedang login (atau null kalau belum pernah mengajukan). */
  async getMyLatest() {
    const { data } = await apiClient.get<ApiResponse<UnbanRequest | null>>("/unban-requests/my/latest");
    return data.data;
  },

  // --- Admin ---
  // UPDATE 09 — search (nama/username & email, dicocokkan backend) + filter status + pagination server-side.
  async getRequests(params: {
    search?: string;
    status?: UnbanRequestStatus;
    page?: number;
    limit?: number;
    signal?: AbortSignal;
  } = {}) {
    const { search, status, page = 1, limit = 10, signal } = params;
    const { data } = await apiClient.get<ApiResponse<UnbanRequest[]>>("/unban-requests", {
      params: { ...(search ? { search } : {}), ...(status ? { status } : {}), page, limit },
      signal,
    });
    const meta = (data.meta ?? {}) as Partial<UnbanRequestListMeta>;
    const items = data.data ?? [];
    return {
      items,
      meta: {
        page: meta.page ?? page,
        limit: meta.limit ?? limit,
        total: meta.total ?? items.length,
        totalPages: meta.totalPages ?? 1,
      } satisfies UnbanRequestListMeta,
    };
  },

  async approve(id: string) {
    const { data } = await apiClient.patch<ApiResponse<UnbanRequest>>(`/unban-requests/${id}/approve`);
    return data.data;
  },

  async reject(id: string) {
    const { data } = await apiClient.patch<ApiResponse<UnbanRequest>>(`/unban-requests/${id}/reject`);
    return data.data;
  },

  /** UPDATE 09 — hapus permohonan yang sudah diproses (backend menolak yang masih "menunggu"). */
  async remove(id: string) {
    const { data } = await apiClient.delete<ApiResponse<{ id: string }>>(`/unban-requests/${id}`);
    return data.data;
  },
};
