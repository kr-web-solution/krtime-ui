"use client";

import type { ReactNode } from "react";

export type DataTableColumn<T> = {
  key: string;
  header: string;
  className?: string;
  cell: (row: T) => ReactNode;
};

type DataTableProps<T> = {
  columns: DataTableColumn<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  empty?: string;
  selectable?: {
    selectedKeys: Set<string>;
    onChange: (keys: Set<string>) => void;
    isRowDisabled?: (row: T) => boolean;
  };
};

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  empty = "None yet.",
  selectable,
}: DataTableProps<T>) {
  if (rows.length === 0) {
    return <p className="mt-2 text-sm text-muted">{empty}</p>;
  }

  const enabledKeys = selectable
    ? rows
        .filter((row) => !selectable.isRowDisabled?.(row))
        .map((row) => rowKey(row))
    : [];
  const allSelected =
    enabledKeys.length > 0 &&
    enabledKeys.every((key) => selectable?.selectedKeys.has(key));
  const someSelected =
    !allSelected && enabledKeys.some((key) => selectable?.selectedKeys.has(key));

  function toggleAll() {
    if (!selectable) return;
    if (allSelected) {
      selectable.onChange(new Set());
      return;
    }
    selectable.onChange(new Set(enabledKeys));
  }

  function toggleRow(key: string, disabled?: boolean) {
    if (!selectable || disabled) return;
    const next = new Set(selectable.selectedKeys);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    selectable.onChange(next);
  }

  return (
    <div className="mt-3 overflow-x-auto rounded-control border border-border">
      <table className="min-w-full divide-y divide-border text-left text-sm">
        <thead className="bg-surface-2/80">
          <tr>
            {selectable ? (
              <th scope="col" className="w-10 px-3 py-2.5">
                <input
                  type="checkbox"
                  aria-label="Select all"
                  checked={allSelected}
                  ref={(el) => {
                    if (el) el.indeterminate = someSelected;
                  }}
                  onChange={toggleAll}
                  className="h-4 w-4 rounded border-border accent-primary"
                />
              </th>
            ) : null}
            {columns.map((col) => (
              <th
                key={col.key}
                scope="col"
                className={`px-3 py-2.5 text-xs font-semibold uppercase tracking-wide text-muted ${col.className ?? ""}`}
              >
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border bg-surface">
          {rows.map((row) => {
            const key = rowKey(row);
            const disabled = selectable?.isRowDisabled?.(row) ?? false;
            const checked = selectable?.selectedKeys.has(key) ?? false;
            return (
              <tr
                key={key}
                className={`align-middle ${checked ? "bg-primary/5" : ""}`}
              >
                {selectable ? (
                  <td className="w-10 px-3 py-3">
                    <input
                      type="checkbox"
                      aria-label="Select row"
                      checked={checked}
                      disabled={disabled}
                      onChange={() => toggleRow(key, disabled)}
                      className="h-4 w-4 rounded border-border accent-primary disabled:opacity-40"
                    />
                  </td>
                ) : null}
                {columns.map((col) => (
                  <td
                    key={col.key}
                    className={`px-3 py-3 text-ink ${col.className ?? ""}`}
                  >
                    {col.cell(row)}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
