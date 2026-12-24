import React, { useEffect, useState } from 'react';
import { SpriteIcon } from '../components/SpriteIcon';

export type NavTab = 'PLAY' | 'ROOMS' | 'SOLO' | 'COLLECTION' | 'RANKS' | 'ACHIEVEMENTS' | 'PROFILE';

interface BottomNavBarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onExit?: () => void;
  dailyBadgeCount?: number;
  isAuthenticated?: boolean;
  apiReachable?: boolean;
}

interface NavItemDef {
  id: NavTab;
  label: string;
  iconSrc?: string;
  sprite?: 'home' | 'exit' | 'trophy';
  group: 'MAIN' | 'COMPETE';
  desktopOnly?: boolean;
}

const ITEMS: NavItemDef[] = [
  { id: 'PLAY', label: 'Home', sprite: 'home', group: 'MAIN' },
  { id: 'COLLECTION', label: 'Customize', iconSrc: '/icons/style.svg', group: 'MAIN' },
  { id: 'SOLO', label: 'Daily Tasks', iconSrc: '/icons/daily-task.svg', group: 'MAIN' },
  { id: 'RANKS', label: 'Ranking', iconSrc: '/icons/ranking.svg', group: 'COMPETE' },
  { id: 'ACHIEVEMENTS', label: 'Achievements', sprite: 'trophy', group: 'COMPETE', desktopOnly: true },
  { id: 'PROFILE', label: 'Profile', iconSrc: '/icons/profile.svg', group: 'COMPETE' },
];

export const BottomNavBar: React.FC<BottomNavBarProps> = ({
  activeTab,
  onSelectTab,
  onExit,
  dailyBadgeCount = 0,
  isAuthenticated = false,
  apiReachable = false,
}) => {
  const [isRail, setIsRail] = useState(false);
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const statusTitle = !isOnline
    ? 'Offline'
    : isAuthenticated && apiReachable
      ? 'Online · Live'
      : isAuthenticated ? 'Server unavailable' : 'Guest · Local';
  const statusSubtitle = !isOnline
    ? 'Local Play available'
    : isAuthenticated && apiReachable
      ? 'Ready to play'
      : isAuthenticated ? 'Local Play available' : 'Sign in for online';
  const statusDotColor = !isOnline
    ? '#F59E0B'
    : isAuthenticated && apiReachable
      ? undefined
      : '#94A3B8';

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

  const renderIcon = (item: NavItemDef) => {
    if (item.iconSrc) {
      return <img src={item.iconSrc} alt="" className="dosely-ico-img" aria-hidden="true" />;
    }
    if (item.sprite === 'trophy') {
      return (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4Z" />
          <path d="M7 5H4v2a3 3 0 0 0 3 3M17 5h3v2a3 3 0 0 1-3 3" />
        </svg>
      );
    }
    return <SpriteIcon name={item.sprite === 'exit' ? 'exit' : 'home'} size={18} />;
  };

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
          <span className="dosely-mark">
            <img src="/logo.png" alt="Magnetic Rope Game" className="dosely-mark__img" />
          </span>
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
                  className={`dosely-snav__item ${isActive ? 'is-active' : ''} ${item.desktopOnly ? 'dosely-desktop-only' : ''}`}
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
                  className={`dosely-snav__item ${isActive ? 'is-active' : ''} ${item.desktopOnly ? 'dosely-desktop-only' : ''}`}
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
            <span
              className="dosely-open-dot"
              style={statusDotColor ? { background: statusDotColor, boxShadow: 'none' } : undefined}
            />
          </span>
          <span className="dosely-open-text">
            <strong>{statusTitle}</strong>
            <small>{statusSubtitle}</small>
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
