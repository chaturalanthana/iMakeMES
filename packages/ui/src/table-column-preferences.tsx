import { createContext, useContext, type ReactNode } from 'react';

export type TableColumnPreferenceApi = {
  tables: Record<string, string[]>;
  ready: boolean;
  save: (tableId: string, columnIds: string[]) => void;
};

const TableColumnPreferenceContext = createContext<TableColumnPreferenceApi | null>(null);

export function TableColumnPreferenceProvider({
  value,
  children,
}: {
  value: TableColumnPreferenceApi;
  children: ReactNode;
}) {
  return (
    <TableColumnPreferenceContext.Provider value={value}>{children}</TableColumnPreferenceContext.Provider>
  );
}

export function useTableColumnPreferences() {
  return useContext(TableColumnPreferenceContext);
}
