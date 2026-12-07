import React from 'react';
import {
  Clock,
  Compass,
  Cpu,
  Download,
  Flame,
  Gamepad2,
  GraduationCap,
  History,
  Home,
  Leaf,
  Music2,
  Newspaper,
  Settings,
  ThumbsUp,
  Users,
  X,
  Youtube,
} from 'lucide-react';
import type { SidebarSection, VideoCategory } from '../types/video';

interface SidebarProps {
  isOpen: boolean;
  isWatchView: boolean;
  activeSection: SidebarSection;
  activeCategory: VideoCategory;
  onSelectSection: (section: SidebarSection) => void;
  onSelectCategory: (category: VideoCategory) => void;
  onOpenSettings: () => void;
  onCloseMobile: () => void;
  counts: {
    youtube: number;
    subscriptions: number;
    history: number;
    liked: number;
    watchLater: number;
    offline: number;
  };
}

const PRIMARY_ITEMS: {
  id: SidebarSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'youtube', label: 'YouTube', icon: Youtube },
  { id: 'trending', label: 'Trending', icon: Flame },
  { id: 'subscriptions', label: 'Subscriptions', icon: Users },
  { id: 'history', label: 'Watch History', icon: History },
  { id: 'liked', label: 'Liked Videos', icon: ThumbsUp },
  { id: 'watchLater', label: 'Watch Later', icon: Clock },
  { id: 'offline', label: 'Offline', icon: Download },
];

const CATEGORY_ITEMS: {
  id: VideoCategory;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'All', label: 'All', icon: Compass },
  { id: 'Music', label: 'Music', icon: Music2 },
  { id: 'Tech', label: 'Tech', icon: Cpu },
  { id: 'News', label: 'News', icon: Newspaper },
  { id: 'Education', label: 'Education', icon: GraduationCap },
  { id: 'Gaming', label: 'Gaming', icon: Gamepad2 },
  { id: 'Nature', label: 'Nature', icon: Leaf },
];

export const Sidebar: React.FC<SidebarProps> = ({
  isOpen,
  isWatchView,
  activeSection,
  activeCategory,
  onSelectSection,
  onSelectCategory,
  onOpenSettings,
  onCloseMobile,
  counts,
}) => {
  const getCount = (id: SidebarSection): number | undefined => {
    switch (id) {
      case 'youtube':
        return counts.youtube;
      case 'subscriptions':
        return counts.subscriptions;
      case 'history':
        return counts.history;
      case 'liked':
        return counts.liked;
      case 'watchLater':
        return counts.watchLater;
      case 'offline':
        return counts.offline;
      default:
        return undefined;
    }
  };

  // On Watch View on desktop, sidebar acts as a sleek overlay drawer only when opened
  const desktopCollapsed = !isOpen;

  return (
    <>
      {/* Mobile / Overlay Backdrop */}
      {isOpen && (
        <div
          className={`fixed inset-0 z-40 bg-black/50 backdrop-blur-[1px] ${
            isWatchView ? 'block' : 'md:hidden'
          }`}
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}

      <aside
        aria-label="Primary navigation"
        className={`sp-scrollbar flex flex-col border-r border-neutral-200 bg-white transition-transform duration-200 dark:border-[#272727] dark:bg-[#0f0f0f] ${
          isWatchView
            ? `fixed top-[81px] bottom-0 left-0 z-50 w-60 overflow-y-auto px-3 py-3 sm:top-16 ${
                isOpen ? 'translate-x-0 shadow-2xl' : '-translate-x-full'
              }`
            : `fixed top-[81px] bottom-0 left-0 z-50 overflow-y-auto sm:top-16 md:sticky md:top-16 md:z-20 md:h-[calc(100vh-4rem)] md:translate-x-0 ${
                isOpen
                  ? 'w-60 translate-x-0 px-3 py-3 shadow-2xl md:shadow-none'
                  : '-translate-x-full md:w-[72px] md:translate-x-0 md:px-1.5 md:py-3'
              }`
        }`}
      >
        {/* Mobile drawer close header */}
        <div className="mb-2 flex items-center justify-between px-2 md:hidden">
          <span className="font-display text-sm font-semibold text-neutral-500 dark:text-neutral-400">
            Browse
          </span>
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation menu"
            className="flex h-8 w-8 items-center justify-center rounded-full text-neutral-600 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-[#272727]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Main Library Links */}
        <nav className="space-y-1">
          {PRIMARY_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeSection === item.id;
            const count = getCount(item.id);
            const isCompact = desktopCollapsed && !isWatchView;

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectSection(item.id);
                  onCloseMobile();
                }}
                aria-current={isActive ? 'page' : undefined}
                title={item.label}
                className={`flex w-full items-center rounded-xl transition-colors focus-visible:outline-2 focus-visible:outline-red-500 ${
                  isCompact
                    ? 'flex-col justify-center gap-1 px-1 py-2.5 text-[10px]'
                    : 'gap-3.5 px-3 py-2.5 text-sm'
                } ${
                  isActive
                    ? 'bg-neutral-100 font-semibold text-[#0f0f0f] dark:bg-[#272727] dark:text-white'
                    : 'font-medium text-neutral-700 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-[#1f1f1f]'
                }`}
              >
                <Icon
                  className={`h-5 w-5 shrink-0 ${
                    isActive ? 'text-red-600 dark:text-red-500' : ''
                  }`}
                />
                <span className={isCompact ? 'truncate max-w-full' : 'flex-1 truncate text-left'}>
                  {item.label}
                </span>
                {!isCompact && typeof count === 'number' && count > 0 && (
                  <span className="font-mono text-xs tabular-nums text-neutral-500 dark:text-neutral-400">
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Category Filters (visible when expanded) */}
        <div
          className={`mt-4 border-t border-neutral-200 pt-4 dark:border-[#272727] ${
            desktopCollapsed && !isWatchView ? 'hidden' : 'block'
          }`}
        >
          <h2 className="mb-2 px-3 font-display text-xs font-semibold tracking-wide text-neutral-500 dark:text-neutral-400">
            Categories
          </h2>
          <div className="space-y-1">
            {CATEGORY_ITEMS.map((cat) => {
              const Icon = cat.icon;
              const isActive = activeCategory === cat.id;

              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    onSelectCategory(cat.id);
                    onCloseMobile();
                  }}
                  aria-pressed={isActive}
                  className={`flex w-full items-center gap-3.5 rounded-xl px-3 py-2 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-red-500 ${
                    isActive
                      ? 'bg-red-600/10 font-semibold text-red-600 dark:bg-red-500/15 dark:text-red-400'
                      : 'font-medium text-neutral-700 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-[#1f1f1f]'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{cat.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Settings Action */}
        <div className="mt-4 border-t border-neutral-200 pt-3 dark:border-[#272727]">
          <button
            type="button"
            data-testid="sidebar-settings-btn"
            onClick={() => {
              onOpenSettings();
              onCloseMobile();
            }}
            title="Settings"
            className={`flex w-full items-center rounded-xl font-medium text-neutral-700 transition-colors hover:bg-neutral-100 focus-visible:outline-2 focus-visible:outline-red-500 dark:text-neutral-300 dark:hover:bg-[#1f1f1f] ${
              desktopCollapsed && !isWatchView
                ? 'flex-col justify-center gap-1 px-1 py-2.5 text-[10px]'
                : 'gap-3.5 px-3 py-2.5 text-sm'
            }`}
          >
            <Settings className="h-5 w-5 shrink-0" />
            <span
              className={
                desktopCollapsed && !isWatchView ? 'max-w-full truncate' : 'flex-1 truncate text-left'
              }
            >
              Settings
            </span>
          </button>
        </div>
      </aside>
    </>
  );
};
