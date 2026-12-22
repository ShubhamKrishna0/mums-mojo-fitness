import React from 'react';

export type BadgeVariant =
  | 'brand'
  | 'success'
  | 'warning'
  | 'danger'
  | 'info'
  | 'neutral'
  | 'purple';

export interface AdminBadgeProps {
  children: React.ReactNode;
  variant?: BadgeVariant;
  size?: 'sm' | 'md' | 'lg';
  dot?: boolean;
  className?: string;
}

const variantStyles: Record<BadgeVariant, { bg: string; text: string; dot: string }> = {
  brand: {
    bg: 'bg-brand-soft text-brand-ink border-brand/20',
    text: 'text-brand-ink font-semibold',
    dot: 'bg-brand',
  },
  success: {
    bg: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    text: 'text-emerald-700 font-semibold',
    dot: 'bg-emerald-500',
  },
  warning: {
    bg: 'bg-amber-50 text-amber-800 border-amber-200',
    text: 'text-amber-800 font-semibold',
    dot: 'bg-amber-500',
  },
  danger: {
    bg: 'bg-rose-50 text-rose-700 border-rose-200',
    text: 'text-rose-700 font-semibold',
    dot: 'bg-rose-500',
  },
  info: {
    bg: 'bg-sky-50 text-sky-700 border-sky-200',
    text: 'text-sky-700 font-semibold',
    dot: 'bg-sky-500',
  },
  neutral: {
    bg: 'bg-gray-100 text-gray-700 border-gray-200',
    text: 'text-gray-700 font-medium',
    dot: 'bg-gray-400',
  },
  purple: {
    bg: 'bg-purple-50 text-purple-700 border-purple-200',
    text: 'text-purple-700 font-semibold',
    dot: 'bg-purple-500',
  },
};

const sizeStyles = {
  sm: 'px-2 py-0.5 text-xs',
  md: 'px-2.5 py-1 text-xs',
  lg: 'px-3 py-1.5 text-sm',
};

export const AdminBadge: React.FC<AdminBadgeProps> = ({
  children,
  variant = 'neutral',
  size = 'md',
  dot = false,
  className = '',
}) => {
  const style = variantStyles[variant] || variantStyles.neutral;
  const sizeStyle = sizeStyles[size];

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border ${style.bg} ${sizeStyle} font-medium tracking-tight ${className}`}
    >
      {dot && <span className={`w-1.5 h-1.5 rounded-full ${style.dot}`} />}
      {children}
    </span>
  );
};

export default AdminBadge;
