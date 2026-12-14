import React from 'react';
import {
  NavAchievementsIcon,
  NavCustomizeIcon,
  NavExitIcon,
  NavHomeIcon,
  NavProfileIcon,
  NavTasksIcon,
} from '../components/GameIcons';

export type NavTab = 'PLAY' | 'ROOMS' | 'SOLO' | 'COLLECTION' | 'ACHIEVEMENTS' | 'PROFILE';

interface BottomNavBarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onExit?: () => void;
  dailyBadgeCount?: number;
}

const ITEMS: Array<{
  id: NavTab;
  mobileLabel: string;
  railLabel: string;
  Icon: React.FC<{ size?: number }>;
}> = [
  { id: 'PLAY', mobileLabel: 'Home', railLabel: 'Home', Icon: NavHomeIcon },
  { id: 'COLLECTION', mobileLabel: 'Customize', railLabel: 'Customize', Icon: NavCustomizeIcon },
  { id: 'SOLO', mobileLabel: 'Daily Tasks', railLabel: 'Daily Tasks', Icon: NavTasksIcon },
  { id: 'ACHIEVEMENTS', mobileLabel: 'Achievements', railLabel: 'Achievements', Icon: NavAchievementsIcon },
  { id: 'PROFILE', mobileLabel: 'Profile', railLabel: 'Profile', Icon: NavProfileIcon },
];

export const BottomNavBar: React.FC<BottomNavBarProps> = ({
  activeTab,
  onSelectTab,
  onExit,
  dailyBadgeCount = 0,
}) => {
  return (
    <nav className="mrg-nav" aria-label="Main Navigation">
      {ITEMS.map((item) => {
        const isActive = activeTab === item.id || (item.id === 'PLAY' && activeTab === 'ROOMS');
        const Icon = item.Icon;
        return (
          <button
            key={item.id}
            type="button"
            className={`mrg-nav-item ${isActive ? 'active' : ''}`}
            onClick={() => onSelectTab(item.id)}
          >
            <span className="mrg-nav-icon-wrap" style={{ position: 'relative', display: 'inline-flex' }}>
              <Icon size={21} />
              {item.id === 'SOLO' && dailyBadgeCount > 0 && (
                <span className="mrg-nav-badge">{dailyBadgeCount}</span>
              )}
            </span>
            <span className="mrg-nav-label">{item.railLabel}</span>
          </button>
        );
      })}

      {onExit && (
        <button
          type="button"
          className="mrg-nav-item mrg-nav-exit"
          onClick={onExit}
        >
          <span className="mrg-nav-icon-wrap" style={{ display: 'inline-flex' }}>
            <NavExitIcon size={20} />
          </span>
          <span className="mrg-nav-label">Exit</span>
        </button>
      )}
    </nav>
  );
};
