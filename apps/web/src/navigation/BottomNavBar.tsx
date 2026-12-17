import React, { useEffect, useState } from 'react';
import { SpriteIcon } from '../components/SpriteIcon';

export type NavTab = 'PLAY' | 'ROOMS' | 'SOLO' | 'COLLECTION' | 'ACHIEVEMENTS' | 'PROFILE';

interface BottomNavBarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onExit?: () => void;
  dailyBadgeCount?: number;
}

interface NavItemDef {
  id: NavTab;
  label: string;
  iconSrc?: string;
  sprite?: 'home' | 'exit';
  group: 'MAIN' | 'COMPETE';
}

const ITEMS: NavItemDef[] = [
  { id: 'PLAY', label: 'Home', sprite: 'home', group: 'MAIN' },
  { id: 'COLLECTION', label: 'Customize', iconSrc: '/icons/style.svg', group: 'MAIN' },
  { id: 'SOLO', label: 'Daily Tasks', iconSrc: '/icons/daily-task.svg', group: 'MAIN' },
  { id: 'ACHIEVEMENTS', label: 'Leaderboard', iconSrc: '/icons/ranking.svg', group: 'COMPETE' },
  { id: 'PROFILE', label: 'Profile', iconSrc: '/icons/profile.svg', group: 'COMPETE' },
];

export const BottomNavBar: React.FC<BottomNavBarProps> = ({
  activeTab,
  onSelectTab,
  onExit,
  dailyBadgeCount = 0,
}) => {
  const [isRail, setIsRail] = useState(false);

  // Dosely `[` keyboard shortcut to toggle sidebar rail mode
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        e.key === '[' &&
        !(e.target instanceof HTMLInputElement) &&
        !(e.target instanceof HTMLTextAreaElement)
      ) {
        setIsRail((r) => !r);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const renderIcon = (item: NavItemDef) =>
    item.iconSrc ? (
      <img src={item.iconSrc} alt="" className="dosely-ico-img" aria-hidden="true" />
    ) : (
      <SpriteIcon name={item.sprite ?? 'home'} size={18} />
    );

  const mainItems = ITEMS.filter((i) => i.group === 'MAIN');
  const competeItems = ITEMS.filter((i) => i.group === 'COMPETE');

  return (
    <aside
      className={`dosely-side ${isRail ? 'is-rail' : ''}`}
      aria-label="Main Navigation"
    >
      {/* Desktop Header: Brand Mark + Collapse Toggle */}
      <div className="dosely-side__head">
        <button
          type="button"
          className="dosely-brand"
          onClick={() => onSelectTab('PLAY')}
          title="Magnetic Rope Game"
        >
          <span className="dosely-mark" aria-hidden="true">
            <SpriteIcon name="magnet" size={22} />
          </span>
          <span className="dosely-brand__text">Magnetic</span>
        </button>

        <button
          type="button"
          className="dosely-collapse"
          aria-pressed={isRail}
          aria-label={isRail ? 'Expand sidebar' : 'Collapse sidebar'}
          title="Toggle sidebar ([)"
          onClick={() => setIsRail((r) => !r)}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="3" y="4" width="18" height="16" rx="3" />
            <path d="M9 4v16" />
            <path d="m15 9-3 3 3 3" />
          </svg>
        </button>
      </div>

      {/* Nav Groups (Desktop) / 5-Tab Pill (Mobile) */}
      <nav className="dosely-snav" aria-label="Primary">
        <div className="dosely-snav__group">
          <span className="dosely-snav__ghead">Main Menu</span>
          <div className="dosely-snav__items">
            {mainItems.map((item) => {
              const isActive = activeTab === item.id || (item.id === 'PLAY' && activeTab === 'ROOMS');
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={isActive ? 'page' : undefined}
                  className={`dosely-snav__item ${isActive ? 'is-active' : ''}`}
                  onClick={() => onSelectTab(item.id)}
                  title={item.label}
                >
                  <span className="dosely-snav__ico">{renderIcon(item)}</span>
                  <span className="dosely-snav__label">{item.label}</span>
                  {item.id === 'SOLO' && dailyBadgeCount > 0 && (
                    <span className="dosely-snav__count">{dailyBadgeCount}</span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <div className="dosely-snav__group">
          <span className="dosely-snav__ghead">Compete</span>
          <div className="dosely-snav__items">
            {competeItems.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={isActive ? 'page' : undefined}
                  className={`dosely-snav__item ${isActive ? 'is-active' : ''}`}
                  onClick={() => onSelectTab(item.id)}
                  title={item.label}
                >
                  <span className="dosely-snav__ico">{renderIcon(item)}</span>
                  <span className="dosely-snav__label">{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </nav>

      {/* Desktop Footer: Live Status + Exit */}
      <div className="dosely-side__foot">
        <div className="dosely-side__open">
          <span className="dosely-open-dot-wrap" aria-hidden="true">
            <span className="dosely-open-dot" />
          </span>
          <span className="dosely-open-text">
            <strong>Online · Live</strong>
            <small>Ready to play</small>
          </span>
        </div>

        {onExit && (
          <button
            type="button"
            className="dosely-snav__item dosely-exit-btn"
            onClick={onExit}
            title="Replay Intro / Exit"
          >
            <span className="dosely-snav__ico">
              <SpriteIcon name="exit" size={18} />
            </span>
            <span className="dosely-snav__label">Exit</span>
          </button>
        )}
      </div>
    </aside>
  );
};
