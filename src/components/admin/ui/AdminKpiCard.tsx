import React from 'react';

export interface AdminKpiCardProps {
  title: string;
  value: string | number;
  subtitle?: string;
  icon?: React.ReactNode;
  trend?: {
    value: string | number;
    isPositive?: boolean;
    label?: string;
  };
  badge?: React.ReactNode;
  variant?: 'default' | 'brand' | 'success' | 'warning' | 'danger' | 'purple';
  onClick?: () => void;
  className?: string;
}

const variantCardStyles = {
  default: 'bg-white border-gray-200/80 hover:border-gray-300',
  brand: 'bg-gradient-to-br from-brand-tint via-white to-white border-brand/20 hover:border-brand/40',
  success: 'bg-gradient-to-br from-emerald-50/50 via-white to-white border-emerald-200/80 hover:border-emerald-300',
  warning: 'bg-gradient-to-br from-amber-50/50 via-white to-white border-amber-200/80 hover:border-amber-300',
  danger: 'bg-gradient-to-br from-rose-50/50 via-white to-white border-rose-200/80 hover:border-rose-300',
  purple: 'bg-gradient-to-br from-purple-50/50 via-white to-white border-purple-200/80 hover:border-purple-300',
};

const iconBackgrounds = {
  default: 'bg-gray-100 text-gray-700',
  brand: 'bg-brand-soft text-brand-dark',
  success: 'bg-emerald-100 text-emerald-700',
  warning: 'bg-amber-100 text-amber-800',
  danger: 'bg-rose-100 text-rose-700',
  purple: 'bg-purple-100 text-purple-700',
};

export const AdminKpiCard: React.FC<AdminKpiCardProps> = ({
  title,
  value,
  subtitle,
  icon,
  trend,
  badge,
  variant = 'default',
  onClick,
  className = '',
}) => {
  return (
    <div
      onClick={onClick}
      className={`relative rounded-xl border p-4 shadow-sm transition-all duration-200 ${
        variantCardStyles[variant]
      } ${onClick ? 'cursor-pointer hover:shadow-md hover:-translate-y-0.5' : ''} ${className}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider truncate">
            {title}
          </p>
          <div className="flex items-baseline gap-2 mt-1.5">
            <span className="text-2xl sm:text-3xl font-bold text-gray-900 tracking-tight tabular-nums">
              {value}
            </span>
            {badge}
          </div>
          {(subtitle || trend) && (
            <div className="flex items-center gap-2 mt-1.5 text-xs">
              {trend && (
                <span
                  className={`font-semibold inline-flex items-center gap-0.5 ${
                    trend.isPositive ? 'text-emerald-600' : 'text-rose-600'
                  }`}
                >
                  {trend.isPositive ? '↑' : '↓'} {trend.value}
                  {trend.label && (
                    <span className="text-gray-400 font-normal ml-0.5">{trend.label}</span>
                  )}
                </span>
              )}
              {subtitle && <span className="text-gray-500 truncate">{subtitle}</span>}
            </div>
          )}
        </div>
        {icon && (
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${iconBackgrounds[variant]}`}
          >
            {icon}
          </div>
        )}
      </div>
    </div>
  );
};

export default AdminKpiCard;
