import React from 'react';
import type { VideoCategory } from '../types/video';

interface CategoryBarProps {
  activeCategory: VideoCategory;
  onSelectCategory: (category: VideoCategory) => void;
}

const CATEGORIES: VideoCategory[] = [
  'All',
  'Music',
  'Tech',
  'News',
  'Education',
  'Gaming',
  'Nature',
];

export const CategoryBar: React.FC<CategoryBarProps> = ({
  activeCategory,
  onSelectCategory,
}) => {
  return (
    <div
      role="tablist"
      aria-label="Filter videos by category"
      className="sp-scrollbar flex items-center gap-2 overflow-x-auto pb-1"
    >
      {CATEGORIES.map((category) => {
        const isActive = activeCategory === category;
        return (
          <button
            key={category}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onSelectCategory(category)}
            className={`shrink-0 rounded-lg px-3.5 py-1.5 text-sm font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-red-500 ${
              isActive
                ? 'bg-[#0f0f0f] text-white dark:bg-[#f1f1f1] dark:text-[#0f0f0f]'
                : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200 dark:bg-[#222222] dark:text-neutral-200 dark:hover:bg-[#303030]'
            }`}
          >
            {category}
          </button>
        );
      })}
    </div>
  );
};
