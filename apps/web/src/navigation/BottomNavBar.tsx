import React from 'react';

export type NavTab = 'PLAY' | 'ROOMS' | 'SOLO' | 'COLLECTION' | 'ACHIEVEMENTS' | 'PROFILE';

interface BottomNavBarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onExit?: () => void;
  dailyBadgeCount?: number;
}

const ITEMS: Array<{ id: NavTab; mobileLabel: string; railLabel: string; icon: string }> = [
  { id: 'PLAY', mobileLabel: 'Home', railLabel: 'Home', icon: '🏠' },
  { id: 'COLLECTION', mobileLabel: 'Customize', railLabel: 'Customize', icon: '🎨' },
  { id: 'SOLO', mobileLabel: 'Daily Tasks', railLabel: 'Daily Tasks', icon: '📅' },
  { id: 'ACHIEVEMENTS', mobileLabel: 'Achievements', railLabel: 'Achievements', icon: '🏆' },
  { id: 'PROFILE', mobileLabel: 'Profile', railLabel: 'Profile', icon: '👤' },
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
        return (
          <button
            key={item.id}
            type="button"
            className={`mrg-nav-item ${isActive ? 'active' : ''}`}
            onClick={() => onSelectTab(item.id)}
          >
            <span style={{ fontSize: '1.25rem', lineHeight: 1, position: 'relative' }}>
              {item.icon}
              {item.id === 'SOLO' && dailyBadgeCount > 0 && (
                <span
                  style={{
                    position: 'absolute',
                    top: '-4px',
                    right: '-8px',
                    minWidth: '15px',
                    height: '15px',
                    borderRadius: '999px',
                    background: '#dc2626',
                    color: '#fff',
                    fontSize: '0.58rem',
                    fontWeight: 800,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: '0 3px',
                  }}
                >
                  {dailyBadgeCount}
                </span>
              )}
            </span>
            <span style={{ fontSize: '0.64rem', lineHeight: 1.1, whiteSpace: 'nowrap' }}>
              {item.railLabel}
            </span>
          </button>
        );
      })}

      {onExit && (
        <button
          type="button"
          className="mrg-nav-item mrg-nav-exit"
          onClick={onExit}
        >
          <span style={{ fontSize: '1.2rem', lineHeight: 1 }}>⏻</span>
          <span style={{ fontSize: '0.66rem', lineHeight: 1.1 }}>Exit</span>
        </button>
      )}
    </nav>
  );
};
