import { Bell, Search } from 'lucide-react';
import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';

export const EventMinimalHeader: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { currentUser } = useAuth();
  const [searchQuery, setSearchQuery] = useState('');

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      navigate(`/events?search=${encodeURIComponent(searchQuery.trim())}`);
    } else {
      navigate('/events');
    }
  };

  const navLinks = [
    { name: 'Home', href: '/', isActive: location.pathname === '/' },
    { name: 'Events', href: '/events', isActive: location.pathname.startsWith('/events') },
    { name: 'Community', href: '/posts', isActive: location.pathname.startsWith('/posts') },
    { name: 'Resources', href: '/resources', isActive: location.pathname.startsWith('/resources') },
    { name: 'About', href: '/about', isActive: location.pathname.startsWith('/about') },
  ];

  // User initial for avatar (default 'S' matching mockup when Shubham is logged in)
  const userInitial =
    currentUser?.firstName?.[0]?.toUpperCase() ||
    currentUser?.displayName?.[0]?.toUpperCase() ||
    'S';

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-gray-100 shadow-xs transition-all">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
        {/* Left: Brand Identity */}
        <Link to="/" className="flex items-center gap-2.5 shrink-0 group">
          <img
            src="/logo.png"
            alt="Moms Fitness Mojo"
            className="w-9 h-9 rounded-full object-cover shadow-xs ring-1 ring-[#F25129]/20 group-hover:scale-105 transition-transform"
          />
          <span className="font-bold text-base tracking-tight text-slate-800 group-hover:text-[#F25129] transition-colors whitespace-nowrap">
            Moms Fitness Mojo
          </span>
        </Link>

        {/* Center: Nav Items */}
        <nav className="hidden lg:flex items-center gap-6 xl:gap-8 h-full">
          {navLinks.map((item) => {
            const isEvents = item.isActive;
            return (
              <Link
                key={item.name}
                to={item.href}
                className={`relative h-full flex items-center text-sm font-medium transition-colors ${
                  isEvents
                    ? 'text-[#F25129] font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {item.name}
                {isEvents && (
                  <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#F25129] rounded-full" />
                )}
              </Link>
            );
          })}
        </nav>

        {/* Right: Search, Notifications & User Avatar */}
        <div className="flex items-center gap-3 sm:gap-4 shrink-0">
          {/* Search bar */}
          <form onSubmit={handleSearchSubmit} className="relative hidden sm:block w-36 md:w-44 lg:w-56">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search events..."
              className="w-full pl-9 pr-3 py-1.5 bg-slate-100/80 hover:bg-slate-100 focus:bg-white text-xs sm:text-sm text-slate-800 placeholder-slate-400 rounded-full border border-transparent focus:border-[#F25129]/30 focus:ring-2 focus:ring-[#F25129]/10 focus:outline-none transition-all"
            />
          </form>

          {/* Notification Bell */}
          <button
            onClick={() => navigate('/notifications')}
            className="relative p-2 text-slate-600 hover:text-slate-900 rounded-full hover:bg-slate-100 transition-colors"
            title="Notifications"
          >
            <Bell className="w-5 h-5" />
            <span className="absolute top-1.5 right-1.5 w-2 h-2 bg-[#F25129] rounded-full ring-2 ring-white" />
          </button>

          {/* User Profile Avatar */}
          {currentUser ? (
            <Link
              to="/profile"
              className="relative flex items-center justify-center w-8 h-8 rounded-full bg-orange-100 text-amber-900 hover:ring-2 hover:ring-[#F25129]/40 transition-all font-semibold text-xs shadow-2xs overflow-hidden"
              title={currentUser.displayName || currentUser.email || 'Profile'}
            >
              {currentUser.photoURL ? (
                <img
                  src={currentUser.photoURL}
                  alt={currentUser.displayName || 'Avatar'}
                  className="w-full h-full object-cover"
                />
              ) : (
                <span>{userInitial}</span>
              )}
            </Link>
          ) : (
            <Link
              to="/login"
              className="flex items-center justify-center w-8 h-8 rounded-full bg-orange-100 text-amber-900 font-semibold text-xs hover:bg-orange-200 transition-colors"
              title="Sign In"
            >
              S
            </Link>
          )}
        </div>
      </div>
    </header>
  );
};
