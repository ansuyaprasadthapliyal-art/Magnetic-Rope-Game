import React from 'react';
import { SpriteIcon, type SpriteIconName } from '../components/SpriteIcon';

export type NavTab = 'PLAY' | 'ROOMS' | 'SOLO' | 'COLLECTION' | 'ACHIEVEMENTS' | 'PROFILE';

interface BottomNavBarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onExit?: () => void;
  dailyBadgeCount?: number;
}

const ITEMS: Array<{
  id: NavTab;
  label: string;
  icon: SpriteIconName;
}> = [
  { id: 'PLAY', label: 'Home', icon: 'home' },
  { id: 'COLLECTION', label: 'Customize', icon: 'palette' },
  { id: 'SOLO', label: 'Daily Tasks', icon: 'tasks' },
  { id: 'ACHIEVEMENTS', label: 'Leaderboard', icon: 'leaderboard' },
  { id: 'PROFILE', label: 'Profile', icon: 'user' },
];

export const BottomNavBar: React.FC<BottomNavBarProps> = ({
  activeTab,
  onSelectTab,
  onExit,
  dailyBadgeCount = 0,
}) => {
  return (
    <nav className="mrg-nav" aria-label="Main Navigation">
      <div className="mrg-nav-magnet" aria-hidden="true">
        <SpriteIcon name="magnet" size={48} />
      </div>

      {ITEMS.map((item) => {
        const isActive = activeTab === item.id || (item.id === 'PLAY' && activeTab === 'ROOMS');
        return (
          <button
            key={item.id}
            type="button"
            className={`mrg-nav-item ${isActive ? 'active' : ''}`}
            onClick={() => onSelectTab(item.id)}
          >
            {item.id === 'SOLO' && dailyBadgeCount > 0 && (
              <span className="mrg-nav-badge">{dailyBadgeCount}</span>
            )}
            <span className="mrg-nav-ic">
              <SpriteIcon name={item.icon} size={25} />
            </span>
            <span className="mrg-nav-lbl">{item.label}</span>
          </button>
        );
      })}

      <div className="mrg-nav-spacer" />

      {onExit && (
        <button
          type="button"
          className="mrg-nav-item mrg-nav-exit"
          onClick={onExit}
        >
          <span className="mrg-nav-ic">
            <SpriteIcon name="exit" size={25} />
          </span>
          <span className="mrg-nav-lbl">Exit</span>
        </button>
      )}
    </nav>
  );
};
