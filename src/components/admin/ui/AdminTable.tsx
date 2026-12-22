import React from 'react';

/**
 * Dense data table for admin screens: sticky header, compact rows, right-aligned tabular numbers.
 * Compose with <AdminTable><thead><tr><Th/></tr></thead><tbody><tr><Td/></tr></tbody></AdminTable>.
 */
export const AdminTable: React.FC<{ children: React.ReactNode; footer?: React.ReactNode; maxHeight?: string }> = ({
  children,
  footer,
  maxHeight = '70vh',
}) => (
  <div className="rounded-xl border border-gray-200 bg-white overflow-hidden">
    <div className="overflow-auto" style={{ maxHeight }}>
      <table className="w-full text-sm border-collapse">{children}</table>
    </div>
    {footer && <div className="px-4 py-2 border-t border-gray-100 bg-gray-50 text-xs text-gray-500">{footer}</div>}
  </div>
);

export const Th: React.FC<{ children?: React.ReactNode; numeric?: boolean; className?: string }> = ({ children, numeric, className = '' }) => (
  <th
    className={`sticky top-0 z-10 bg-gray-50 border-b border-gray-200 px-3 py-2 text-[11px] font-semibold uppercase tracking-wider text-gray-500 whitespace-nowrap ${
      numeric ? 'text-right' : 'text-left'
    } ${className}`}
  >
    {children}
  </th>
);

export const Td: React.FC<{ children?: React.ReactNode; numeric?: boolean; className?: string; colSpan?: number }> = ({
  children,
  numeric,
  className = '',
  colSpan,
}) => (
  <td
    colSpan={colSpan}
    className={`px-3 py-2 border-b border-gray-100 align-middle ${numeric ? 'text-right tabular-nums whitespace-nowrap' : ''} ${className}`}
  >
    {children}
  </td>
);

export default AdminTable;
