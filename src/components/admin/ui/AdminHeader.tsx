import React from 'react';
import { ArrowLeft, RefreshCw } from 'lucide-react';

export interface AdminHeaderProps {
  title: string;
  subtitle?: string;
  category?: string;
  actions?: React.ReactNode;
  onRefresh?: () => void;
  isRefreshing?: boolean;
  onBack?: () => void;
  backLabel?: string;
  badge?: React.ReactNode;
}

export const AdminHeader: React.FC<AdminHeaderProps> = ({
  title,
  subtitle,
  category,
  actions,
  onRefresh,
  isRefreshing = false,
  onBack,
  backLabel = 'Back',
  badge,
}) => {
  return (
    <div className="mb-6 space-y-2">
      {onBack && (
        <button
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-gray-500 hover:text-brand transition-colors mb-1"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          {backLabel}
        </button>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          {category && (
            <div className="text-xs font-bold text-brand uppercase tracking-wider mb-1 flex items-center gap-1.5">
              <span>{category}</span>
            </div>
          )}
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-2xl sm:text-3xl font-extrabold text-gray-900 tracking-tight">
              {title}
            </h1>
            {badge}
          </div>
          {subtitle && (
            <p className="text-sm text-gray-600 mt-1 max-w-3xl leading-relaxed">{subtitle}</p>
          )}
        </div>

        <div className="flex items-center gap-2 flex-wrap sm:shrink-0">
          {onRefresh && (
            <button
              onClick={onRefresh}
              disabled={isRefreshing}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 text-xs font-semibold shadow-sm transition-all disabled:opacity-50"
              title="Refresh data"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-brand' : ''}`} />
              <span>Refresh</span>
            </button>
          )}
          {actions}
        </div>
      </div>
    </div>
  );
};

export default AdminHeader;
