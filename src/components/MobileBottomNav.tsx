import React from 'react';
import { Download, Home, PlusCircle, Users, Youtube } from 'lucide-react';
import type { SidebarSection } from '../types/video';

interface MobileBottomNavProps {
  activeSection: SidebarSection;
  onSelectSection: (section: SidebarSection) => void;
  onOpenAddModal: () => void;
  offlineCount: number;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  activeSection,
  onSelectSection,
  onOpenAddModal,
  offlineCount,
}) => {
  const navBtn = (
    section: SidebarSection,
    label: string,
    Icon: React.ComponentType<{ className?: string }>,
    badgeCount?: number,
  ) => {
    const active = activeSection === section;
    return (
      <button
        type="button"
        onClick={() => onSelectSection(section)}
        aria-current={active ? 'page' : undefined}
        className={`relative flex h-11 flex-col items-center justify-center gap-0.5 text-[10px] font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-red-500 ${
          active
            ? 'text-red-600 dark:text-red-400'
            : 'text-neutral-600 hover:text-[#0f0f0f] dark:text-neutral-400 dark:hover:text-white'
        }`}
      >
        <div className="relative">
          <Icon className="h-4.5 w-4.5" />
          {typeof badgeCount === 'number' && badgeCount > 0 && (
            <span className="absolute -top-1 -right-2.5 rounded-full bg-red-600 px-1 text-[9px] leading-tight font-bold text-white tabular-nums">
              {badgeCount}
            </span>
          )}
        </div>
        <span>{label}</span>
      </button>
    );
  };

  return (
    <nav
      aria-label="Mobile bottom navigation"
      className="fixed inset-x-0 bottom-0 z-30 grid min-h-11 grid-cols-5 items-center border-t border-neutral-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md dark:border-[#272727] dark:bg-[#0f0f0f]/95 md:hidden"
    >
      {navBtn('home', 'Home', Home)}
      {navBtn('youtube', 'YouTube', Youtube)}

      <button
        type="button"
        onClick={onOpenAddModal}
        aria-label="Add Video"
        className="flex h-11 flex-col items-center justify-center text-neutral-800 transition-transform active:scale-95 focus-visible:outline-2 focus-visible:outline-red-500 dark:text-neutral-100"
      >
        <PlusCircle className="h-6 w-6 text-red-600 dark:text-red-500" />
      </button>

      {navBtn('subscriptions', 'Subs', Users)}
      {navBtn('offline', 'Offline', Download, offlineCount)}
    </nav>
  );
};
