import React from 'react';
import { Search, X, SlidersHorizontal } from 'lucide-react';

export interface FilterOption {
  label: string;
  value: string;
}

export interface FilterDropdown {
  id: string;
  label: string;
  value: string;
  options: FilterOption[];
  onChange: (value: string) => void;
}

export interface AdminFilterBarProps {
  searchQuery: string;
  onSearchChange: (query: string) => void;
  searchPlaceholder?: string;
  dropdowns?: FilterDropdown[];
  activeFiltersCount?: number;
  onClearFilters?: () => void;
  customActions?: React.ReactNode;
  className?: string;
}

export const AdminFilterBar: React.FC<AdminFilterBarProps> = ({
  searchQuery,
  onSearchChange,
  searchPlaceholder = 'Search...',
  dropdowns = [],
  activeFiltersCount = 0,
  onClearFilters,
  customActions,
  className = '',
}) => {
  return (
    <div
      className={`flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3 p-3.5 bg-white rounded-xl border border-gray-200 shadow-sm ${className}`}
    >
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 flex-1 min-w-0">
        {/* Search input */}
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={searchPlaceholder}
            className="w-full pl-9 pr-8 py-2 text-xs rounded-lg border border-gray-200 bg-gray-50/60 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand/30 focus:border-brand transition-all text-gray-900 placeholder:text-gray-400"
          />
          {searchQuery && (
            <button
              onClick={() => onSearchChange('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 p-0.5"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Dropdown Filters */}
        {dropdowns.length > 0 && (
          <div className="flex items-center gap-2 flex-wrap">
            {dropdowns.map((dd) => (
              <div key={dd.id} className="relative min-w-[130px]">
                <select
                  value={dd.value}
                  onChange={(e) => dd.onChange(e.target.value)}
                  className="w-full appearance-none pl-3 pr-8 py-2 text-xs rounded-lg border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 font-medium focus:outline-none focus:ring-2 focus:ring-brand/30 focus:border-brand cursor-pointer transition-all"
                >
                  {dd.options.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <div className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400">
                  <SlidersHorizontal className="w-3 h-3" />
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Clear Filters Button */}
        {activeFiltersCount > 0 && onClearFilters && (
          <button
            onClick={onClearFilters}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-brand hover:text-brand-dark hover:bg-brand-soft/50 rounded-lg transition-colors whitespace-nowrap"
          >
            <X className="w-3.5 h-3.5" />
            <span>Reset filters ({activeFiltersCount})</span>
          </button>
        )}
      </div>

      {customActions && (
        <div className="flex items-center gap-2 shrink-0 border-t lg:border-t-0 pt-2 lg:pt-0 border-gray-100">
          {customActions}
        </div>
      )}
    </div>
  );
};

export default AdminFilterBar;
