"use client";

import { useId } from "react";
import {
  Announcements,
  DndContext,
  DragEndEvent,
  KeyboardSensor,
  Modifier,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical } from "lucide-react";
import { EmptyState } from "@/components/shared/EmptyState";
import type { DataTableColumn } from "@/components/shared/DataTable";
import { cn } from "@/utils/cn";

interface SortableDataTableProps<T> {
  columns: DataTableColumn<T>[];
  /** Data SUDAH dalam urutan tampil saat ini. */
  data: T[];
  rowKey: (row: T) => string;
  /** Nama item untuk label aksesibilitas / pengumuman screen reader. */
  rowLabel: (row: T) => string;
  emptyTitle?: string;
  /**
   * Dipanggil SEKALI setelah drag selesai (drop / konfirmasi keyboard) dengan id
   * dalam urutan akhir — bukan tiap gerakan kecil selama drag.
   */
  onReorder: (orderedIds: string[]) => void | Promise<void>;
  /** true selama urutan sedang disimpan: drag dikunci agar tidak ada request ganda/bentrok. */
  isSaving?: boolean;
}

// Baris hanya boleh bergerak vertikal.
const restrictToVerticalAxis: Modifier = ({ transform }) => ({ ...transform, x: 0 });

function SortableRow<T>({
  id,
  row,
  columns,
  label,
  disabled,
}: {
  id: string;
  row: T;
  columns: DataTableColumn<T>[];
  label: string;
  disabled: boolean;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id,
    disabled,
  });

  return (
    <tr
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(
        "relative border-b border-neutral-50 last:border-0 hover:bg-neutral-50",
        isDragging && "z-10 bg-white opacity-95 shadow-lg ring-1 ring-neutral-200",
        disabled && !isDragging && "opacity-70"
      )}
    >
      <td className="w-10 px-3 py-3.5">
        {/* Hanya handle ini yang bisa di-drag, sehingga tombol/link/switch di baris tetap aman diklik. */}
        <button
          type="button"
          ref={setActivatorNodeRef}
          {...attributes}
          {...listeners}
          disabled={disabled}
          aria-roledescription="item yang dapat diurutkan"
          aria-label={`Ubah urutan: ${label}`}
          style={{ touchAction: "none" }}
          className={cn(
            "rounded p-1 text-neutral-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-neutral-900",
            disabled ? "cursor-not-allowed opacity-40" : "cursor-grab hover:bg-neutral-100 hover:text-neutral-700 active:cursor-grabbing"
          )}
        >
          <GripVertical className="h-4 w-4" />
        </button>
      </td>
      {columns.map((col) => (
        <td key={col.key} className={`px-5 py-3.5 text-neutral-700 ${col.className ?? ""}`}>
          {col.render(row)}
        </td>
      ))}
    </tr>
  );
}

/**
 * Tabel admin dengan baris yang bisa diurutkan lewat drag & drop (@dnd-kit).
 * Mendukung mouse, sentuhan, dan keyboard (fokus handle → Spasi/Enter untuk
 * mengangkat, ↑/↓ untuk memindah, Spasi/Enter untuk menjatuhkan, Esc untuk batal).
 * <DataTable> generic sengaja tidak diubah agar halaman admin lain tidak terdampak.
 */
export function SortableDataTable<T>({
  columns,
  data,
  rowKey,
  rowLabel,
  emptyTitle = "Belum ada data",
  onReorder,
  isSaving = false,
}: SortableDataTableProps<T>) {
  const dndId = useId();
  const sensors = useSensors(
    // distance: klik biasa pada handle tidak dianggap drag.
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const ids = data.map(rowKey);
  const labelOf = (id: string) => {
    const row = data.find((r) => rowKey(r) === id);
    return row ? rowLabel(row) : "item";
  };
  const position = (id: string | number | undefined) => ids.indexOf(String(id)) + 1;

  const announcements: Announcements = {
    onDragStart: ({ active }) => `${labelOf(String(active.id))} diangkat dari posisi ${position(active.id)} dari ${ids.length}.`,
    onDragOver: ({ active, over }) =>
      over ? `${labelOf(String(active.id))} berada di posisi ${position(over.id)} dari ${ids.length}.` : undefined,
    onDragEnd: ({ active, over }) =>
      over
        ? `${labelOf(String(active.id))} dijatuhkan di posisi ${position(over.id)} dari ${ids.length}.`
        : `${labelOf(String(active.id))} dijatuhkan, urutan tidak berubah.`,
    onDragCancel: ({ active }) => `Dibatalkan. ${labelOf(String(active.id))} kembali ke posisi semula.`,
  };

  function handleDragEnd({ active, over }: DragEndEvent) {
    if (isSaving || !over || active.id === over.id) return;
    const from = ids.indexOf(String(active.id));
    const to = ids.indexOf(String(over.id));
    if (from === -1 || to === -1) return;
    void onReorder(arrayMove(ids, from, to));
  }

  if (data.length === 0) {
    return (
      <div className="rounded-xl border border-neutral-100 bg-white">
        <EmptyState title={emptyTitle} />
      </div>
    );
  }

  return (
    <div className="overflow-x-auto rounded-xl border border-neutral-100 bg-white" aria-busy={isSaving}>
      <DndContext
        id={dndId}
        sensors={sensors}
        collisionDetection={closestCenter}
        modifiers={[restrictToVerticalAxis]}
        onDragEnd={handleDragEnd}
        accessibility={{
          announcements,
          screenReaderInstructions: {
            draggable:
              "Tekan Spasi atau Enter untuk mengangkat item. Gunakan panah atas/bawah untuk memindahkan, Spasi atau Enter untuk menjatuhkan, Escape untuk membatalkan.",
          },
        }}
      >
        <SortableContext items={ids} strategy={verticalListSortingStrategy}>
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-neutral-100 bg-neutral-50 text-neutral-500">
                <th className="w-10 px-3 py-3 font-medium">
                  <span className="sr-only">Urutan</span>
                </th>
                {columns.map((col) => (
                  <th key={col.key} className={`px-5 py-3 font-medium ${col.className ?? ""}`}>
                    {col.header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.map((row) => (
                <SortableRow
                  key={rowKey(row)}
                  id={rowKey(row)}
                  row={row}
                  columns={columns}
                  label={rowLabel(row)}
                  disabled={isSaving}
                />
              ))}
            </tbody>
          </table>
        </SortableContext>
      </DndContext>
      {isSaving && (
        <p role="status" className="border-t border-neutral-100 px-5 py-2 text-xs text-neutral-500">
          Menyimpan urutan...
        </p>
      )}
    </div>
  );
}

