import { LayoutDashboard, Loader2, Menu, Search, X } from 'lucide-react';
import React, { Suspense, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../../contexts/AuthContext';
import { ErrorBoundary } from '../../ErrorBoundary';
import { AdminHeader } from '../ui';
import { ADMIN_SECTION_GROUPS, findAdminSection, type AdminSection } from './adminSections';

/**
 * Admin console shell: grouped sidebar (from adminSections), one section at a time, code-split.
 * The active section lives in the URL (?section=…) so links, refresh and back work.
 */
export const AdminLayout: React.FC = () => {
  const [params, setParams] = useSearchParams();
  const { currentUser } = useAuth();
  const active = findAdminSection(params.get('section'));
  const [filter, setFilter] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);

  const groups = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return ADMIN_SECTION_GROUPS;
    return ADMIN_SECTION_GROUPS.map((g) => ({
      ...g,
      sections: g.sections.filter((s) => `${s.label} ${s.description}`.toLowerCase().includes(q)),
    })).filter((g) => g.sections.length > 0);
  }, [filter]);

  const open = (section: AdminSection) => {
    setParams({ section: section.id });
    setMenuOpen(false);
  };

  const nav = (
    <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5" aria-label="Admin sections">
      {groups.map((group) => (
        <div key={group.title}>
          <p className="px-3 mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-gray-400">{group.title}</p>
          <ul className="space-y-0.5">
            {group.sections.map((s) => {
              const isActive = s.id === active.id;
              const Icon = s.icon;
              return (
                <li key={s.id}>
                  <button
                    type="button"
                    onClick={() => open(s)}
                    aria-current={isActive ? 'page' : undefined}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm text-left transition-colors ${
                      isActive ? 'bg-brand-soft text-brand-ink font-semibold' : 'text-gray-700 hover:bg-gray-100'
                    }`}
                  >
                    <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-brand' : 'text-gray-400'}`} />
                    <span className="truncate">{s.label}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
      {groups.length === 0 && <p className="px-3 text-sm text-gray-500">No section matches “{filter}”.</p>}
    </nav>
  );

  const search = (
    <div className="relative">
      <Search className="w-4 h-4 text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
      <input
        id="admin-section-search"
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
        placeholder="Jump to section"
        className="w-full pl-8 pr-3 py-1.5 text-sm rounded-lg border border-gray-200 bg-gray-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand/30"
      />
    </div>
  );

  const Screen = active.component;

  return (
    <div className="min-h-screen bg-gray-50 lg:flex">
      {/* Desktop sidebar */}
      <aside className="hidden lg:flex lg:flex-col w-64 shrink-0 bg-white border-r border-gray-200 sticky top-0 h-screen">
        <div className="p-4 border-b border-gray-100 space-y-3">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-lg bg-brand text-white flex items-center justify-center">
              <LayoutDashboard className="w-4 h-4" />
            </span>
            <div>
              <p className="text-sm font-bold text-gray-900 leading-tight">Mojo Admin</p>
              <p className="text-xs text-gray-500">{currentUser?.displayName || currentUser?.email}</p>
            </div>
          </div>
          {search}
        </div>
        {nav}
        <div className="p-3 border-t border-gray-100 text-xs">
          <Link to="/profile" className="text-gray-500 hover:text-brand-ink">
            ← Back to my profile
          </Link>
        </div>
      </aside>

      {/* Mobile top bar + drawer */}
      <div className="lg:hidden sticky top-0 z-30 flex items-center gap-3 px-4 py-3 bg-white border-b border-gray-200">
        <button type="button" onClick={() => setMenuOpen(true)} className="p-1.5 -ml-1.5 rounded-lg hover:bg-gray-100" aria-label="Open admin menu">
          <Menu className="w-5 h-5 text-gray-700" />
        </button>
        <span className="text-sm font-semibold text-gray-900 truncate">{active.label}</span>
      </div>
      {menuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-gray-900/40" onClick={() => setMenuOpen(false)} />
          <div className="relative w-4/5 max-w-xs bg-white h-full flex flex-col shadow-xl">
            <div className="p-4 border-b border-gray-100 flex items-center justify-between gap-3">
              {search}
              <button type="button" onClick={() => setMenuOpen(false)} className="p-1.5 rounded-lg hover:bg-gray-100" aria-label="Close admin menu">
                <X className="w-4 h-4" />
              </button>
            </div>
            {nav}
          </div>
        </div>
      )}

      {/* Section */}
      <main className="flex-1 min-w-0 px-4 py-5 sm:px-6 lg:px-8 lg:py-8">
        <div className="max-w-7xl mx-auto space-y-5">
          {!active.ownHeader && <AdminHeader title={active.label} subtitle={active.description} />}
          <ErrorBoundary key={active.id}>
            <Suspense
              fallback={
                <div className="py-20 text-center text-sm text-gray-500">
                  <Loader2 className="w-6 h-6 animate-spin mx-auto mb-2 text-brand" />
                  Loading {active.label}…
                </div>
              }
            >
              {active.ownHeader ? (
                <Screen {...(active.props || {})} />
              ) : (
                <div className="bg-white rounded-xl border border-gray-200 p-4 sm:p-6">
                  <Screen {...(active.props || {})} />
                </div>
              )}
            </Suspense>
          </ErrorBoundary>
        </div>
      </main>
    </div>
  );
};

export default AdminLayout;
