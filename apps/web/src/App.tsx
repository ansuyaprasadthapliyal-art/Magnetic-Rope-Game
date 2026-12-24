import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  chooseBotPlacement,
  createCustomRopeState,
  pickAutoDropPoint,
  validatePlacement,
  type BotDifficulty,
  type MagnetVariantId,
  type PhysicsKeyframe,
  type RopeSize,
  type SurfaceTheme,
} from '@mrg/physics';
import {
  DEFAULT_OFFLINE_CONFIG,
  PLAYER_COLORS,
  computeSyncStateHash,
  type MatchOverPayload,
  type PlayerSlot,
  type RoomConfig,
  type RoomSnapshotPayload,
} from '@mrg/shared';
import { soundEngine, triggerHaptic } from './audio/soundEngine';
import { ActiveMatchHUD } from './components/ActiveMatchHUD';
import { ArenaCanvas, TABLE_Y_SCALE } from './components/ArenaCanvas';
import { AuthGateModal } from './components/AuthGateModal';
import { MatchResultScreen } from './components/MatchResultScreen';
import { MatchStartIntro } from './components/MatchStartIntro';
import { MatchmakingOverlay } from './components/MatchmakingOverlay';
import { OfflineSetupModal } from './components/OfflineSetupModal';
import { OpeningIntro } from './components/OpeningIntro';
import { RankUpRevealModal } from './components/RankUpRevealModal';
import { SkyIslandBackdrop } from './components/SkyIslandBackdrop';
import {
  KeyframeInterpolator,
  LocalMatchEngine,
  type OfflineTurnOutcome,
} from './engine/LocalMatchEngine';
import { RemoteMatchClient, type AuthUserProfile } from './engine/RemoteMatchClient';
import type { PhysicsWorkerRequest, PhysicsWorkerResponse } from './workers/physicsWorker';
import {
  LOGIN_REWARDS_7DAY,
  applyXpAndRewards,
  loadProgression,
  saveProgression,
  type PlayerProgressionState,
} from './engine/progression';
import { useInputModality } from './hooks/useInputModality';
import { BottomNavBar, type NavTab } from './navigation/BottomNavBar';
import {
  loadProfileExtras,
  saveProfileExtras,
  type ProfileExtrasState,
} from './engine/achievements';
import { getCurrentRank, type RankEntry } from './engine/ranks';
import {
  MAGNET_SKINS,
  loadMagnetSkinsState,
  saveMagnetSkinsState,
  type MagnetSkinId,
  type MagnetSkinsState,
} from './engine/magnetSkins';
import { getReserveAnchorForPlayer, setActiveMagnetSkin } from './renderer/HematitePieceRenderer';
import { JuiceAnimator } from './renderer/JuiceAnimator';
import { HomeHubScreen } from './screens/HomeHubScreen';
import { getDefaultApiBase } from './engine/apiConfig';
import {
  fetchPendingInvites,
  respondToInvite,
  sendRoomInvite,
  type IncomingRoomInvite,
} from './engine/invites';
import { PrivateLobbyScreen } from './screens/PrivateLobbyScreen';

// Non-match screens are split out of the initial bundle.
const RankLadderScreen = lazy(() =>
  import('./components/RankLadderScreen').then((m) => ({ default: m.RankLadderScreen }))
);
const SoloScreen = lazy(() =>
  import('./screens/TabScreens').then((m) => ({ default: m.SoloScreen }))
);
const AchievementsScreen = lazy(() =>
  import('./screens/TabScreens').then((m) => ({ default: m.AchievementsScreen }))
);
const CollectionScreen = lazy(() =>
  import('./screens/TabScreens').then((m) => ({ default: m.CollectionScreen }))
);
const ProfileScreen = lazy(() =>
  import('./screens/TabScreens').then((m) => ({ default: m.ProfileScreen }))
);

function formatCountdown(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`;
}

export const App: React.FC = () => {
  const modality = useInputModality();
  const [showIntro, setShowIntro] = useState(true);
  const [activeTab, setActiveTab] = useState<NavTab>('PLAY');
  const [inMatchMode, setInMatchMode] = useState<'NONE' | 'OFFLINE' | 'ONLINE'>('NONE');
  const [showOfflineSetup, setShowOfflineSetup] = useState(false);
  const [showPauseModal, setShowPauseModal] = useState(false);
  const [showForfeitConfirm, setShowForfeitConfirm] = useState(false);
  const [forfeitPending, setForfeitPending] = useState(false);
  const [forfeitError, setForfeitError] = useState(false);
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [startReadyPending, setStartReadyPending] = useState(false);
  const [startNowMs, setStartNowMs] = useState(Date.now());
  const [drawRopeMode, setDrawRopeMode] = useState(false);

  const [authUser, setAuthUser] = useState<AuthUserProfile | null>(null);
  const [authGateMode, setAuthGateMode] = useState<'NONE' | 'GOOGLE_SIGNIN' | 'NAME_SETUP'>('NONE');
  const [authGateReason, setAuthGateReason] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [authStatus, setAuthStatus] = useState<string | null>(null);
  const [isMatchmaking, setIsMatchmaking] = useState(false);
  const [playerName, setPlayerName] = useState('Alex M.');
  const [ropeSize, setRopeSize] = useState<RopeSize>('MEDIUM');
  const [surface, setSurface] = useState<SurfaceTheme>('WOOD');
  const [turnTimerSec, setTurnTimerSec] = useState<number>(25);
  const [magnetsPerPlayer] = useState(10);
  const [progression, setProgression] = useState<PlayerProgressionState>(() => loadProgression());
  const prevRankLevelRef = useRef<number>(getCurrentRank(progression.level).level);
  const [rankUpReveal, setRankUpReveal] = useState<RankEntry | null>(null);
  useEffect(() => {
    const nextRank = getCurrentRank(progression.level);
    if (nextRank.level > prevRankLevelRef.current) {
      prevRankLevelRef.current = nextRank.level;
      setRankUpReveal(nextRank);
    } else if (nextRank.level < prevRankLevelRef.current) {
      // Account reset / switch
      prevRankLevelRef.current = nextRank.level;
    }
  }, [progression.level]);
  const [magnetSkins, setMagnetSkins] = useState<MagnetSkinsState>(() => {
    const loaded = loadMagnetSkinsState();
    setActiveMagnetSkin(loaded.equipped);
    return loaded;
  });
  const [profileExtras, setProfileExtras] = useState<ProfileExtrasState>(() =>
    loadProfileExtras(progression.loginStreak)
  );
  const updateProfileExtras = useCallback((patch: Partial<ProfileExtrasState>) => {
    setProfileExtras((prev) => {
      const next = { ...prev, ...patch };
      saveProfileExtras(next);
      return next;
    });
  }, []);

  const updateProgression = useCallback(
    (updater: (prev: PlayerProgressionState) => PlayerProgressionState) => {
      setProgression((prev) => {
        const next = updater(prev);
        saveProgression(next);
        soundEngine.muted = !next.soundEnabled;
        soundEngine.hapticsEnabled = next.hapticsEnabled;
        return next;
      });
    },
    []
  );

  useEffect(() => {
    soundEngine.muted = !progression.soundEnabled;
    soundEngine.hapticsEnabled = progression.hapticsEnabled;
    setMuted(!progression.soundEnabled);
  }, [progression.soundEnabled, progression.hapticsEnabled]);

  const [engine, setEngine] = useState<LocalMatchEngine | null>(null);
  const [botDifficulty, setBotDifficulty] = useState<BotDifficulty>('MEDIUM');
  const [muted, setMuted] = useState(false);
  const [lastSnapKeyframes, setLastSnapKeyframes] = useState<PhysicsKeyframe[] | null>(null);
  const [, setRenderTick] = useState(0);  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [hubStatus, setHubStatus] = useState<string | null>(null);

  const [remoteSnap, setRemoteSnap] = useState<RoomSnapshotPayload | null>(null);
  const [onlineResult, setOnlineResult] = useState<MatchOverPayload | null>(null);
  const [remoteDrag, setRemoteDrag] = useState<{
    playerId: string;
    xFp: number;
    yFp: number;
    active: boolean;
  } | null>(null);
  const [remoteEmote, setRemoteEmote] = useState<{ playerId: string; emoteId: string; ts: number } | null>(null);
  const [relayRttMs, setRelayRttMs] = useState<number | null>(null);
  const [localTimerSec, setLocalTimerSec] = useState<number | null>(null);
  const localTurnTimerRef = useRef<{ key: string; remaining: number }>({ key: '', remaining: 0 });
  const [rejoinCountdownSec, setRejoinCountdownSec] = useState<number | null>(null);
  const [joinInput, setJoinInput] = useState('');
  const [pendingInvites, setPendingInvites] = useState<IncomingRoomInvite[]>([]);

  const remoteClientRef = useRef<RemoteMatchClient | null>(null);
  const interpolatorRef = useRef(new KeyframeInterpolator());
  const juiceRef = useRef(new JuiceAnimator());
  const pendingOfflineOutcomeRef = useRef<OfflineTurnOutcome | null>(null);
  const recordMatchProgressRef = useRef<(opts: { won: boolean; online: boolean; zeroSnap: boolean }) => void>(() => {});
  const onlineResultRef = useRef<MatchOverPayload | null>(null);
  const onlineResultRecordedRef = useRef(false);
  const pendingOnlineSnapRef = useRef<{
    stones: Array<{ id: number; x: number; y: number; color: string }>;
    playerIndex: number;
  } | null>(null);
  const remoteEmoteTimerRef = useRef<number | null>(null);
  const remoteDragTimerRef = useRef<number | null>(null);

  const mmPollRef = useRef<number | null>(null);
  const engineRef = useRef<LocalMatchEngine | null>(null);
  const executeOfflinePlacementRef = useRef<
    (xFp: number, yFp: number, variantId?: MagnetVariantId) => void
  >(() => {});
  const botWorkerRef = useRef<Worker | null>(null);
  const botRequestSeqRef = useRef(0);
  const botRequestKeyRef = useRef<string | null>(null);
  const botRequestTimerRef = useRef<number | null>(null);
  const mainRef = useRef<HTMLElement | null>(null);

  // Reset hub scroll position on every tab switch so Home always opens cleanly at the top.
  useEffect(() => {
    if (mainRef.current) mainRef.current.scrollTop = 0;
  }, [activeTab]);

  if (!remoteClientRef.current) {
    remoteClientRef.current = new RemoteMatchClient(getDefaultApiBase());
  }

  useEffect(() => {
    const restored = remoteClientRef.current?.user;
    if (restored && restored.provider === 'GOOGLE') {
      setAuthUser(restored);
      setPlayerName(restored.username);
      if (restored.profileComplete === false) {
        setAuthGateMode('NAME_SETUP');
      }
    } else {
      setAuthGateMode('GOOGLE_SIGNIN');
    }
    // Pre-warm Cloudflare Worker / API & Redis/Postgres pools during intro
    void fetch(`${getDefaultApiBase()}/health`).catch(() => {});
  }, []);

  // Surface a refresh prompt only when an already-open app receives a newer
  // build. Never auto-reload: that could interrupt a live match.
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    let hadController = Boolean(navigator.serviceWorker.controller);
    const markAvailable = () => {
      if (hadController) setUpdateAvailable(true);
    };
    const onMessage = (event: MessageEvent<{ type?: string }>) => {
      if (event.data?.type === 'MRG_NEW_VERSION') markAvailable();
    };
    navigator.serviceWorker.addEventListener('controllerchange', markAvailable);
    navigator.serviceWorker.addEventListener('message', onMessage);
    void navigator.serviceWorker.ready
      .then((registration) => {
        registration.addEventListener('updatefound', () => {
          const installing = registration.installing;
          if (!installing || !navigator.serviceWorker.controller) return;
          installing.addEventListener('statechange', () => {
            if (installing.state === 'installed') markAvailable();
          });
        });
      })
      .catch(() => {});
    return () => {
      navigator.serviceWorker.removeEventListener('controllerchange', markAvailable);
      navigator.serviceWorker.removeEventListener('message', onMessage);
    };
  }, []);

  useEffect(() => {
    if (inMatchMode !== 'ONLINE') {
      setRelayRttMs(null);
      return;
    }
    const readRtt = () => setRelayRttMs(remoteClientRef.current?.getRelayRttMs() ?? null);
    readRtt();
    const timer = window.setInterval(readRtt, 1000);
    return () => window.clearInterval(timer);
  }, [inMatchMode]);

  const handleGoogleCredential = async (credential: string) => {
    setAuthBusy(true);
    setAuthStatus('Signing in with Google...');
    try {
      const user = await remoteClientRef.current!.loginWithGoogle(credential);
      setAuthUser(user);
      setPlayerName(user.username);
      setAuthStatus(null);
      setAuthGateReason(null);
      setAuthGateMode(user.profileComplete ? 'NONE' : 'NAME_SETUP');
    } catch (err: any) {
      setAuthStatus(err?.message ?? 'Google sign-in failed');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSaveProfileName = async (name: string) => {
    setAuthBusy(true);
    setAuthStatus(null);
    try {
      const updated = await remoteClientRef.current!.updateProfileName(name);
      setAuthUser(updated);
      setPlayerName(updated.username);
      setAuthGateMode('NONE');
    } catch (err: any) {
      setAuthStatus(err?.message ?? 'Could not save name');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLogout = () => {
    remoteClientRef.current?.logout();
    setAuthUser(null);
    setPlayerName('Alex M.');
    setAuthStatus(null);
    setAuthGateMode('GOOGLE_SIGNIN');
  };

  const requireGoogleForOnline = (actionLabel: string): boolean => {
    if (remoteClientRef.current?.isGoogleAuthenticated) {
      if (authUser?.profileComplete === false) {
        setAuthGateMode('NAME_SETUP');
        return false;
      }
      return true;
    }
    setAuthGateReason(`Continue with Google to access ${actionLabel}.`);
    setAuthGateMode('GOOGLE_SIGNIN');
    return false;
  };

  const forceUpdate = useCallback(() => setRenderTick((t) => t + 1), []);
  const getServerNowMs = useCallback(
    () => remoteClientRef.current?.getServerNowMs() ?? Date.now(),
    []
  );

  const sendQuickChat = useCallback((emoteId: string) => {
    remoteClientRef.current?.sendEmote(emoteId);
    const myId = remoteClientRef.current?.userId;
    if (!myId) return;
    setRemoteEmote({ playerId: myId, emoteId, ts: Date.now() });
    if (remoteEmoteTimerRef.current !== null) window.clearTimeout(remoteEmoteTimerRef.current);
    remoteEmoteTimerRef.current = window.setTimeout(() => {
      setRemoteEmote((current) =>
        current && current.playerId === myId && current.emoteId === emoteId ? null : current
      );
      remoteEmoteTimerRef.current = null;
    }, 2600);
  }, []);

  const quickChatSenderName = remoteEmote
    ? remoteSnap?.players.find((p) => p.id === remoteEmote.playerId)?.name ??
      (remoteEmote.playerId === remoteClientRef.current?.userId ? 'You' : 'Opponent')
    : null;

  // A finished match is terminal. Every path that declares a winner funnels
  // through here so stale relay/REST frames cannot repaint a playable board.
  const commitOnlineResult = useCallback((over: MatchOverPayload) => {
    if (onlineResultRef.current) return;
    onlineResultRef.current = over;
    setOnlineResult(over);
    setRemoteDrag(null);
    setStatusBanner(null);
    setShowPauseModal(false);
    setShowForfeitConfirm(false);
    remoteClientRef.current?.lockFinishedMatch();

    if (!onlineResultRecordedRef.current) {
      onlineResultRecordedRef.current = true;
      const didWin = over.winnerId === remoteClientRef.current?.userId;
      recordMatchProgressRef.current({ won: didWin, online: true, zeroSnap: false });
      if (didWin) soundEngine.playVictory();
      triggerHaptic(didWin ? 'WIN' : 'LIGHT');
    }
  }, []);

  // Forfeit is committed only from the server response. While the request is
  // in flight the player sees a terminal pending screen and cannot re-enter
  // the board or trigger a second forfeit.
  const submitForfeit = useCallback(async () => {
    if (forfeitPending) return;
    const client = remoteClientRef.current;
    if (!client) return;

    setShowPauseModal(false);
    setShowForfeitConfirm(false);
    setForfeitError(false);
    setForfeitPending(true);

    const result = await client.leaveMatch();
    const committed = result ?? onlineResultRef.current;
    if (committed) {
      commitOnlineResult(committed);
      setForfeitError(false);
    } else {
      setStatusBanner('Forfeit was not confirmed — use RETRY FORFEIT.');
      setForfeitError(true);
    }
    setForfeitPending(false);
  }, [commitOnlineResult, forfeitPending]);

  const connectToOnlineRoom = useCallback(
    (
      wsUrl: string,
      roomToken: string,
      roomCode?: string,
      initialInfo?: { roomId?: string; snapshot?: RoomSnapshotPayload }
    ) => {
      interpolatorRef.current = new KeyframeInterpolator();
      juiceRef.current.reset();
      setOnlineResult(null);
      onlineResultRef.current = null;
      onlineResultRecordedRef.current = false;
      setRemoteDrag(null);
      if (remoteDragTimerRef.current !== null) {
        window.clearTimeout(remoteDragTimerRef.current);
        remoteDragTimerRef.current = null;
      }
      setRemoteEmote(null);
      if (remoteEmoteTimerRef.current !== null) {
        window.clearTimeout(remoteEmoteTimerRef.current);
        remoteEmoteTimerRef.current = null;
      }
      setRejoinCountdownSec(null);
      setShowPauseModal(false);
      setShowForfeitConfirm(false);
      setForfeitPending(false);
      setForfeitError(false);
      setStartReadyPending(false);

      remoteClientRef.current!.connectWebSocket(
        wsUrl,
        roomToken,
        {
        onSnapshot: (snap) => {
          // Once a result exists, a late PLAYING frame is stale. Ignore it.
          if (onlineResultRef.current && snap.phase === 'PLAYING') return;
          setRemoteSnap(snap);
          if (snap.phase === 'STARTING') {
            // A rematch returns to STARTING. Clear the previous result only
            // when the server confirms the new round.
            setOnlineResult(null);
            onlineResultRef.current = null;
            onlineResultRecordedRef.current = false;
            setInMatchMode('ONLINE');
            setStatusBanner(null);
            setShowPauseModal(false);
            setShowForfeitConfirm(false);
            setStartReadyPending(false);
          } else if (snap.phase === 'FINISHED') {
            setInMatchMode('ONLINE');
            setStatusBanner(null);
          } else if (snap.phase === 'LOBBY') {
            setActiveTab('ROOMS');
            setInMatchMode('NONE');
          } else {
            setInMatchMode('ONLINE');
            const active = snap.players.find((p) => p.id === snap.activePlayerId);
            setStatusBanner(
              active?.id === remoteClientRef.current?.userId
                ? 'Your turn! Drag inside the rope.'
                : `${active?.name ?? 'Opponent'}'s turn...`
            );
          }
          setHubStatus(roomCode ? `Joined room ${roomCode}` : null);
        },
        onSimulation: (sim) => {
          soundEngine.playDrop();
          setRemoteDrag(null);
          const speed = sim.pickedUpCount >= 3 ? 0.75 : 1.0;
          interpolatorRef.current.start(sim.keyframes, speed);
          setRemoteSnap((prev) => {
            if (!prev) return prev;
            const next = { ...prev, players: prev.players.map((p) => ({ ...p })) };
            for (const p of next.players) {
              if (sim.updatedPlayerCounts[p.id] !== undefined) {
                p.remainingMagnets = sim.updatedPlayerCounts[p.id];
              }
            }
            const lastKf = sim.keyframes[sim.keyframes.length - 1];
            const placedIdx = Math.max(0, next.players.findIndex((p) => p.id === sim.placedBy));
            const placedColor = next.players[placedIdx]?.color ?? '#c89b54';

            if (lastKf && sim.snappedClusters.length > 0) {
              const snappedSet = new Set(sim.snappedClusters.flat());
              pendingOnlineSnapRef.current = {
                playerIndex: placedIdx,
                stones: lastKf.magnets
                  .filter((m) => snappedSet.has(m.id))
                  .map((m) => ({
                    id: m.id,
                    x: m.xFp / 65536,
                    y: m.yFp / 65536,
                    color: placedColor,
                  })),
              };
            } else {
              pendingOnlineSnapRef.current = null;
            }

            if (lastKf) {
              const snappedIds = new Set(sim.snappedClusters.flat());
              const prevById = new Map(prev.worldState.magnets.map((m) => [m.id, m]));
              const seen = new Set<number>();
              const mergedMagnets: typeof prev.worldState.magnets = [];
              for (const m of lastKf.magnets) {
                if (snappedIds.has(m.id) || seen.has(m.id)) continue;
                seen.add(m.id);
                const prior = prevById.get(m.id);
                mergedMagnets.push({
                  id: m.id,
                  // Keep each stone's real owner: never repaint the whole board
                  // with the last placer's color.
                  ownerId: prior?.ownerId ?? sim.placedBy,
                  variantId: prior?.variantId ?? sim.placement.variantId ?? 'STANDARD',
                  pos: { x: m.xFp, y: m.yFp },
                  vel: { x: 0, y: 0 },
                  force: { x: 0, y: 0 },
                  radiusFp: prior?.radiusFp ?? next.worldState.magnets[0]?.radiusFp ?? 917504,
                  massFp: prior?.massFp ?? 65536,
                  dipoleStrengthFp: prior?.dipoleStrengthFp ?? 65536,
                  polarity: prior?.polarity ?? 1,
                  clusterId: -1,
                });
              }
              next.worldState = {
                ...next.worldState,
                rope: {
                  ...next.worldState.rope,
                  nodes: next.worldState.rope.nodes.map((n, i) => ({
                    ...n,
                    pos: lastKf.rope[i]
                      ? { x: lastKf.rope[i].xFp, y: lastKf.rope[i].yFp }
                      : n.pos,
                  })),
                },
                magnets: mergedMagnets,
              };
            }
            return next;
          });
          if (sim.pickedUpCount > 0) {
            setLastSnapKeyframes(sim.keyframes);
            setStatusBanner(`SNAP! ${sim.pickedUpCount} magnets collected!`);
          } else if (sim.placedBy === remoteClientRef.current?.userId) {
            setStatusBanner('Move confirmed.');
          }
          forceUpdate();
        },
        onTurnStart: (t) => {
          setRemoteDrag(null);
          setRemoteSnap((prev) =>
            prev
              ? {
                  ...prev,
                  currentTurn: t.turn,
                  activePlayerId: t.activePlayerId,
                  turnDeadlineMs: t.turnDeadlineMs,
                }
              : prev
          );
        },
        onOpponentDrag: (drag) => {
          if (remoteDragTimerRef.current !== null) {
            window.clearTimeout(remoteDragTimerRef.current);
            remoteDragTimerRef.current = null;
          }
          if (!drag.active) {
            setRemoteDrag(null);
            return;
          }
          setRemoteDrag(drag);
          // A lost "inactive" frame must not leave a ghost magnet on the board.
          remoteDragTimerRef.current = window.setTimeout(() => {
            setRemoteDrag(null);
            remoteDragTimerRef.current = null;
          }, 1200);
        },
        onEmote: (emote) => {
          setRemoteEmote({ playerId: emote.playerId, emoteId: emote.emoteId, ts: Date.now() });
          if (remoteEmoteTimerRef.current !== null) {
            window.clearTimeout(remoteEmoteTimerRef.current);
          }
          remoteEmoteTimerRef.current = window.setTimeout(() => {
            setRemoteEmote((current) =>
              current && current.playerId === emote.playerId && current.emoteId === emote.emoteId ? null : current
            );
            remoteEmoteTimerRef.current = null;
          }, 2600);
        },
        onMatchOver: (over) => commitOnlineResult(over),
        onActionRejected: (reason) => setStatusBanner(`Rejected: ${reason}`),
        onConnectionStatus: (msg) => setStatusBanner(msg),
      },
      initialInfo
      );
    },
    [commitOnlineResult, forceUpdate]
  );

  // Support /join/CODE deep links and auto-reconnect active room after page reload
  useEffect(() => {
    const match = window.location.pathname.match(/^\/join\/([A-Za-z0-9]{4,8})$/i);
    if (match) {
      if (!remoteClientRef.current?.isGoogleAuthenticated) {
        setAuthGateReason('Continue with Google to join this Private Room.');
        setAuthGateMode('GOOGLE_SIGNIN');
        return;
      }
      const code = match[1].toUpperCase();
      void (async () => {
        try {
          const room = await remoteClientRef.current!.joinRoomByCode(code, magnetSkins.equipped);
          connectToOnlineRoom(room.wsUrl, room.roomToken, room.roomCode, {
            roomId: room.roomId,
            snapshot: room.snapshot,
          });
        } catch (err: any) {
          setHubStatus(err?.message ?? 'Could not join room code');
        }
      })();
      return;
    }

    const savedRoom = remoteClientRef.current?.getSavedActiveRoom();
    if (savedRoom && remoteClientRef.current?.isGoogleAuthenticated) {
      connectToOnlineRoom(savedRoom.wsUrl, savedRoom.roomToken, savedRoom.roomCode, {
        roomId: savedRoom.roomId,
      });
    }
  }, [connectToOnlineRoom]);

  const startOfflineMatch = (
    config: RoomConfig,
    players: PlayerSlot[],
    difficulty: BotDifficulty
  ) => {
    interpolatorRef.current = new KeyframeInterpolator();
    juiceRef.current.reset();
    pendingOfflineOutcomeRef.current = null;
    localTurnTimerRef.current = { key: '', remaining: 0 };
    setBotDifficulty(difficulty);
    setLastSnapKeyframes(null);
    setShowOfflineSetup(false);
    setShowPauseModal(false);
    setEngine(new LocalMatchEngine(config, players));
    setInMatchMode('OFFLINE');
    setStatusBanner('Drag inside the rope and release to place.');
  };

  const quickStartPassAndPlay = () => {
    const config: RoomConfig = {
      ...DEFAULT_OFFLINE_CONFIG,
      ropeSize,
      surface,
      magnetsPerPlayer,
      turnTimerSec: turnTimerSec > 0 ? turnTimerSec : 25,
      playerCap: 2,
    };
    const players: PlayerSlot[] = [
      {
        id: 'local-p1',
        name: playerName || 'Player 1',
        color: PLAYER_COLORS[0],
        skinId: magnetSkins.equipped,
        isBot: false,
        mmr: 1000,
        remainingMagnets: magnetsPerPlayer,
        connected: true,
        ready: true,
        isHost: true,
      },
      {
        id: 'local-p2',
        name: 'Player 2',
        color: PLAYER_COLORS[1],
        isBot: false,
        mmr: 1000,
        remainingMagnets: magnetsPerPlayer,
        connected: true,
        ready: true,
        isHost: false,
      },
    ];
    startOfflineMatch(config, players, 'MEDIUM');
  };

  const startBotMatch = (diff: BotDifficulty) => {
    const config: RoomConfig = {
      ...DEFAULT_OFFLINE_CONFIG,
      ropeSize,
      surface,
      magnetsPerPlayer,
      turnTimerSec: turnTimerSec > 0 ? turnTimerSec : 25,
      playerCap: 2,
    };
    const players: PlayerSlot[] = [
      {
        id: 'local-p1',
        name: playerName || 'You',
        color: PLAYER_COLORS[0],
        skinId: magnetSkins.equipped,
        isBot: false,
        mmr: 1000,
        remainingMagnets: magnetsPerPlayer,
        connected: true,
        ready: true,
        isHost: true,
      },
      {
        id: 'local-bot',
        name: `Bot (${diff})`,
        color: PLAYER_COLORS[1],
        isBot: true,
        mmr: 1000,
        remainingMagnets: magnetsPerPlayer,
        connected: true,
        ready: true,
        isHost: false,
      },
    ];
    startOfflineMatch(config, players, diff);
  };

  const handleCreatePrivateRoom = async () => {
    if (!requireGoogleForOnline('Private Custom Rooms')) return;
    setHubStatus('Creating private room...');
    try {
      const room = await remoteClientRef.current!.createCustomRoom(
        {
          ropeSize,
          surface,
          magnetsPerPlayer,
          turnTimerSec,
        },
        magnetSkins.equipped
      );
      connectToOnlineRoom(room.wsUrl, room.roomToken, room.roomCode, {
        roomId: room.roomId,
        snapshot: room.snapshot,
      });
    } catch (err: any) {
      setHubStatus(err?.message ?? 'Could not create room');
    }
  };

  // Poll incoming direct room invites every 12s while signed in on the hub (skipped when hidden).
  useEffect(() => {
    const client = remoteClientRef.current;
    if (inMatchMode !== 'NONE' || !authUser || authUser.provider !== 'GOOGLE' || !client?.sessionToken) {
      return;
    }
    const token = client.sessionToken;
    let cancelled = false;
    const pull = async () => {
      if (document.hidden || cancelled) return;
      const list = await fetchPendingInvites(token);
      if (!cancelled) setPendingInvites(list);
    };
    void pull();
    const timer = window.setInterval(() => void pull(), 12_000);
    const onVis = () => {
      if (!document.hidden) void pull();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [inMatchMode, authUser]);

  const handleJoinByCode = async (code: string) => {
    if (code.trim().length < 4) return;
    if (!requireGoogleForOnline('Private Custom Rooms')) return;
    setHubStatus(`Joining ${code}...`);
    try {
      const room = await remoteClientRef.current!.joinRoomByCode(code, magnetSkins.equipped);
      connectToOnlineRoom(room.wsUrl, room.roomToken, room.roomCode, {
        roomId: room.roomId,
        snapshot: room.snapshot,
      });
    } catch (err: any) {
      setHubStatus(err?.message ?? 'Room not found');
    }
  };

  const handleInvitePlayer = async (targetUserId: string, targetUsername: string) => {
    if (!requireGoogleForOnline('Direct Player Invites')) return;
    const client = remoteClientRef.current;
    const token = client?.sessionToken;
    if (!client || !token) return;
    setHubStatus(`Inviting ${targetUsername}...`);
    try {
      const room = await client.createCustomRoom(
        { ropeSize, surface, magnetsPerPlayer, turnTimerSec },
        magnetSkins.equipped
      );
      const sent = await sendRoomInvite(token, targetUserId, room.roomCode);
      connectToOnlineRoom(room.wsUrl, room.roomToken, room.roomCode, {
        roomId: room.roomId,
        snapshot: room.snapshot,
      });
      setHubStatus(
        sent
          ? `Invite sent to ${targetUsername}! Waiting in room ${room.roomCode}...`
          : `Room ${room.roomCode} ready — share the code with ${targetUsername}.`
      );
    } catch (err: any) {
      setHubStatus(err?.message ?? 'Could not send invite');
    }
  };

  const handleAcceptInvite = async (invite: IncomingRoomInvite) => {
    const token = remoteClientRef.current?.sessionToken;
    setPendingInvites((prev) => prev.filter((i) => i.id !== invite.id));
    if (token) {
      const res = await respondToInvite(token, invite.id, 'ACCEPT');
      const code = res.roomCode ?? invite.roomCode;
      void handleJoinByCode(code);
      return;
    }
    void handleJoinByCode(invite.roomCode);
  };

  const handleDeclineInvite = async (invite: IncomingRoomInvite) => {
    const token = remoteClientRef.current?.sessionToken;
    setPendingInvites((prev) => prev.filter((i) => i.id !== invite.id));
    if (token) {
      void respondToInvite(token, invite.id, 'DECLINE');
    }
  };

  const handleQuickMatch = async () => {
    if (!requireGoogleForOnline('Online Matchmaking')) return;
    setIsMatchmaking(true);
    setHubStatus(null);
    try {
      const res = await remoteClientRef.current!.enqueueMatchmaking(ropeSize, magnetSkins.equipped);
      if (res.status === 'MATCHED') {
        setIsMatchmaking(false);
        connectToOnlineRoom(res.wsUrl, res.roomToken, undefined, {
          roomId: res.roomId,
          snapshot: res.snapshot,
        });
        return;
      }
      mmPollRef.current = window.setInterval(async () => {
        try {
          const st = await remoteClientRef.current!.pollMatchmaking();
          if (st.status === 'MATCHED') {
            if (mmPollRef.current) window.clearInterval(mmPollRef.current);
            mmPollRef.current = null;
            setIsMatchmaking(false);
            connectToOnlineRoom(st.wsUrl, st.roomToken, undefined, {
              roomId: st.roomId,
              snapshot: st.snapshot,
            });
          }
        } catch {
          // Transient network blip — retry on next poll tick
        }
      }, 700);
    } catch (err: any) {
      setIsMatchmaking(false);
      setHubStatus(err?.message ?? 'Matchmaking unavailable');
    }
  };

  const handleCancelMatchmaking = async () => {
    if (mmPollRef.current) {
      window.clearInterval(mmPollRef.current);
      mmPollRef.current = null;
    }
    setIsMatchmaking(false);
    await remoteClientRef.current?.cancelMatchmaking();
  };

  const handleDailyPuzzle = async () => {
    setHubStatus('Loading today’s puzzle...');
    try {
      const data = await remoteClientRef.current!.fetchDailyPuzzle();
      const config: RoomConfig = {
        ...DEFAULT_OFFLINE_CONFIG,
        ropeSize: 'MEDIUM',
        surface: 'WOOD',
        magnetsPerPlayer: data.parMoves ?? 3,
        playerCap: 1,
      };
      const players: PlayerSlot[] = [
        {
          id: 'puzzle-you',
          name: playerName || 'You',
          color: PLAYER_COLORS[0],
          skinId: magnetSkins.equipped,
          isBot: false,
          mmr: 1000,
          remainingMagnets: data.parMoves ?? 3,
          connected: true,
          ready: true,
          isHost: true,
        },
      ];
      const puzzleEngine = new LocalMatchEngine(config, players);
      puzzleEngine.world = data.worldState;
      setEngine(puzzleEngine);
      setInMatchMode('OFFLINE');
      setStatusBanner(`Daily Puzzle (${data.date}) — Place ${data.parMoves} without snapping!`);
      setHubStatus(null);
    } catch {
      setHubStatus('Offline: Daily puzzle requires internet.');
    }
  };

  const activePlayers =
    inMatchMode === 'OFFLINE' ? (engine?.players ?? []) : (remoteSnap?.players ?? []);
  const playerColors = useMemo(() => {
    const map: Record<string, string> = {};
    for (const p of activePlayers) {
      map[p.id] = p.color;
    }
    return map;
  }, [activePlayers]);

  const onlineMe = remoteSnap?.players.find((p) => p.id === remoteClientRef.current?.userId) ?? null;
  void onlineMe;

  const executeOfflinePlacement = useCallback(
    (xFp: number, yFp: number, variantId: MagnetVariantId = 'STANDARD') => {
      if (!engine) return;
      const placedMagnetId = engine.world.nextMagnetId;
      const res = engine.submitPlacement(xFp, yFp, variantId);
      if (!res.ok) {
        const msgMap: Record<string, string> = {
          OUT_OF_ROPE_BOUNDS: 'Must place inside the rope!',
          TOO_CLOSE_TO_ROPE: 'Too close to the rope edge!',
          OVERLAPS_EXISTING_MAGNET: 'Cannot overlap another magnet!',
        };
        setStatusBanner(msgMap[res.reason] ?? 'Invalid placement');
        return;
      }

      const { outcome } = res;
      pendingOfflineOutcomeRef.current = outcome;
      soundEngine.playDrop();
      triggerHaptic('LIGHT');
      juiceRef.current.startDrop(placedMagnetId);
      interpolatorRef.current.start(
        outcome.simResult.keyframes,
        outcome.pickedUpCount >= 3 ? 0.75 : 1.0
      );
      setStatusBanner(`${outcome.placedBy.name} placed a magnet...`);
      forceUpdate();
    },
    [engine, forceUpdate]
  );

  const finalizeOfflineTurn = useCallback(() => {
    if (!engine) return;
    const resolved = engine.commitTurnResolution();
    pendingOfflineOutcomeRef.current = null;
    if (!resolved) return;

    if (resolved.pickedUpCount > 0) {
      setLastSnapKeyframes(resolved.simResult.keyframes);
      setStatusBanner(
        `SNAP! ${resolved.placedBy.name} collected ${resolved.pickedUpCount}! ${engine.activePlayer.name}'s turn.`
      );
    } else if (engine.phase === 'FINISHED' && engine.winner) {
      setLastSnapKeyframes(null);
      soundEngine.playVictory();
      triggerHaptic('WIN');
      setStatusBanner(`${engine.winner.name} WINS!`);
      const humanWon = !engine.winner.isBot;
      recordMatchProgressRef.current({ won: humanWon, online: false, zeroSnap: false });
    } else {
      setLastSnapKeyframes(null);
      const kfs = resolved.simResult.keyframes;
      let maxDriftPx = 0;
      if (kfs.length >= 2) {
        const first = kfs[0].magnets;
        const last = kfs[kfs.length - 1].magnets;
        for (const startM of first) {
          const endM = last.find((m) => m.id === startM.id);
          if (!endM) continue;
          const dx = (endM.xFp - startM.xFp) / 65536;
          const dy = (endM.yFp - startM.yFp) / 65536;
          const drift = Math.hypot(dx, dy);
          if (drift > maxDriftPx) maxDriftPx = drift;
        }
      }
      if (maxDriftPx >= 3.5) {
        triggerHaptic('LIGHT');
        setStatusBanner(
          `CLOSE CALL! Shifted ${maxDriftPx.toFixed(1)}px — ${engine.activePlayer.name}'s turn!`
        );
      } else {
        setStatusBanner(`Clean drop! ${engine.activePlayer.name}'s turn.`);
      }
    }
    forceUpdate();
  }, [engine, forceUpdate]);

  const handleOfflinePlaybackComplete = useCallback(() => {
    const outcome = pendingOfflineOutcomeRef.current;
    if (!engine || !outcome) {
      forceUpdate();
      return;
    }

    if (outcome.snappedMagnetPositions.length > 0) {
      const anchor = getReserveAnchorForPlayer(outcome.placedByIndex, TABLE_Y_SCALE);
      setStatusBanner(
        `SNAP! ${outcome.pickedUpCount} attracted to ${outcome.placedBy.name}!`
      );
      juiceRef.current.startSnapCollection(
        outcome.snappedMagnetPositions,
        anchor.x,
        anchor.y,
        outcome.placedByIndex,
        TABLE_Y_SCALE
      );
      forceUpdate();
    } else {
      finalizeOfflineTurn();
    }
  }, [engine, finalizeOfflineTurn, forceUpdate]);

  const handleCollectedStoneLanded = useCallback(
    (playerIndex: number) => {
      if (!engine) return;
      engine.incrementCollectedStone(playerIndex);
      soundEngine.playDrop();
      triggerHaptic('LIGHT');
      forceUpdate();
    },
    [engine, forceUpdate]
  );

  // Smooth READY countdown driven by the server clock, not the device clock.
  useEffect(() => {
    if (remoteSnap?.phase !== 'STARTING') return;
    const tick = () => {
      setStartNowMs(remoteClientRef.current?.getServerNowMs() ?? Date.now());
    };
    tick();
    const id = window.setInterval(tick, 100);
    return () => window.clearInterval(id);
  }, [remoteSnap?.phase, remoteSnap?.startRoundId]);

  // Live 1s countdown timer + deterministic auto-drop for Local Pass & Play matches
  const localTurnKey =
    inMatchMode === 'OFFLINE' && engine && engine.phase === 'PLAYING'
      ? `${engine.activePlayerIndex}:${engine.players.map((p) => p.remainingMagnets).join(',')}`
      : '';
  const localIsBotTurn = Boolean(engine?.activePlayer.isBot);
  const localIsAnimating = Boolean(engine?.isAnimatingTurn);
  const localTimerLimit = engine?.config.turnTimerSec ?? 0;

  useEffect(() => {
    if (
      inMatchMode !== 'OFFLINE' ||
      !engine ||
      engine.phase !== 'PLAYING' ||
      localTimerLimit <= 0 ||
      localIsBotTurn
    ) {
      localTurnTimerRef.current = { key: '', remaining: 0 };
      setLocalTimerSec(null);
      return;
    }

    if (localTurnTimerRef.current.key !== localTurnKey) {
      localTurnTimerRef.current = { key: localTurnKey, remaining: localTimerLimit };
    }
    setLocalTimerSec(localTurnTimerRef.current.remaining);

    if (localIsAnimating || showPauseModal) {
      return;
    }

    const id = window.setInterval(() => {
      const next = Math.max(0, localTurnTimerRef.current.remaining - 1);
      localTurnTimerRef.current.remaining = next;
      setLocalTimerSec(next);
      if (next <= 0) {
        window.clearInterval(id);
        if (engine.phase !== 'PLAYING' || engine.isAnimatingTurn || engine.activePlayer.isBot) {
          return;
        }
        const seed =
          (engine.world.magnets.length + 1) * 2654435761 +
          engine.activePlayerIndex * 1013904223;
        const autoPoint = pickAutoDropPoint(engine.world, seed, 'STANDARD');
        if (autoPoint) {
          executeOfflinePlacement(autoPoint.x, autoPoint.y);
        }
      }
    }, 1000);

    return () => window.clearInterval(id);
  }, [
    inMatchMode,
    engine,
    localTurnKey,
    localTimerLimit,
    localIsBotTurn,
    localIsAnimating,
    showPauseModal,
    executeOfflinePlacement,
  ]);

  // 90s rejoin grace countdown. Uses the same server clock as the turn timer.
  useEffect(() => {
    if (
      inMatchMode !== 'ONLINE' ||
      remoteSnap?.phase !== 'PLAYING' ||
      Object.keys(remoteSnap.rejoinDeadlines ?? {}).length === 0
    ) {
      setRejoinCountdownSec(null);
      return;
    }
    const earliestDeadline = Math.min(...Object.values(remoteSnap.rejoinDeadlines ?? {}));
    const updateCountdown = () => {
      const serverNow = remoteClientRef.current?.getServerNowMs() ?? Date.now();
      setRejoinCountdownSec(Math.max(0, Math.ceil((earliestDeadline - serverNow) / 1000)));
    };
    updateCountdown();
    const id = window.setInterval(updateCountdown, 1000);
    return () => window.clearInterval(id);
  }, [inMatchMode, remoteSnap?.phase, remoteSnap?.rejoinDeadlines]);

  // Keep the latest engine / placement callback reachable from the worker
  // callback without re-subscribing on every render.
  engineRef.current = engine;
  executeOfflinePlacementRef.current = executeOfflinePlacement;

  // Dedicated bot worker: HARD search on a crowded board must never freeze the
  // arena animation. Falls back to the synchronous path if unavailable or errored.
  const spawnBotWorker = useCallback(() => {
    if (typeof Worker === 'undefined') return null;
    let worker: Worker;
    try {
      worker = new Worker(new URL('./workers/physicsWorker.ts', import.meta.url), {
        type: 'module',
      });
    } catch {
      return null;
    }

    worker.onmessage = (event: MessageEvent<PhysicsWorkerResponse>) => {
      const data = event.data;
      if (data.kind !== 'BOT') return;
      const { id, move } = data;
      if (id !== botRequestSeqRef.current) return;
      botRequestKeyRef.current = null;
      if (botRequestTimerRef.current !== null) {
        window.clearTimeout(botRequestTimerRef.current);
        botRequestTimerRef.current = null;
      }
      const current = engineRef.current;
      if (!current || current.phase !== 'PLAYING' || !current.activePlayer.isBot) return;
      if (move) {
        executeOfflinePlacementRef.current(move.xFp, move.yFp, move.variantId);
        return;
      }
      const fallback = pickAutoDropPoint(current.world, current.world.turnNumber * 37 + 1, 'STANDARD');
      if (fallback) {
        executeOfflinePlacementRef.current(fallback.x, fallback.y, 'STANDARD');
      }
    };

    worker.onerror = () => {
      const hadPending = botRequestKeyRef.current !== null;
      botRequestKeyRef.current = null;
      botRequestSeqRef.current += 1;
      if (botRequestTimerRef.current !== null) {
        window.clearTimeout(botRequestTimerRef.current);
        botRequestTimerRef.current = null;
      }
      if (botWorkerRef.current === worker) botWorkerRef.current = null;
      worker.terminate();
      if (!hadPending) return;
      const current = engineRef.current;
      if (!current || current.phase !== 'PLAYING' || !current.activePlayer.isBot) return;
      const fallback = chooseBotPlacement(current.world, current.activePlayer.id, 'MEDIUM');
      if (fallback) {
        executeOfflinePlacementRef.current(fallback.xFp, fallback.yFp, fallback.variantId);
      }
    };

    botWorkerRef.current = worker;
    return worker;
  }, []);

  useEffect(() => {
    const worker = spawnBotWorker();
    return () => {
      if (worker) worker.terminate();
      if (botWorkerRef.current === worker) botWorkerRef.current = null;
      if (botRequestTimerRef.current !== null) {
        window.clearTimeout(botRequestTimerRef.current);
        botRequestTimerRef.current = null;
      }
    };
  }, [spawnBotWorker]);

  // Reset in-flight bot request tracking whenever a new offline match or rematch starts.
  useEffect(() => {
    botRequestKeyRef.current = null;
    botRequestSeqRef.current += 1;
    if (botRequestTimerRef.current !== null) {
      window.clearTimeout(botRequestTimerRef.current);
      botRequestTimerRef.current = null;
    }
  }, [engine]);

  // AI bot turn execution
  const botTurnNumber = engine?.world.turnNumber ?? -1;
  const botActiveIndex = engine?.activePlayerIndex ?? -1;
  const botPhase = engine?.phase ?? null;
  const botAnimating = engine?.isAnimatingTurn ?? false;

  useEffect(() => {
    if (
      inMatchMode !== 'OFFLINE' ||
      !engine ||
      engine.phase !== 'PLAYING' ||
      engine.isAnimatingTurn ||
      interpolatorRef.current.isActive ||
      juiceRef.current.isCollecting
    ) {
      return;
    }
    const active = engine.activePlayer;
    if (!active.isBot) return;

    const timer = window.setTimeout(() => {
      if (engine.phase !== 'PLAYING' || engine.isAnimatingTurn || !engine.activePlayer.isBot) {
        return;
      }
      const key = `${engine.world.turnNumber}:${active.id}:${engine.world.magnets.length}:${botDifficulty}`;
      if (botRequestKeyRef.current === key) return;

      const worker = botWorkerRef.current ?? spawnBotWorker();
      if (worker) {
        botRequestKeyRef.current = key;
        const id = ++botRequestSeqRef.current;
        const request: PhysicsWorkerRequest = {
          kind: 'BOT',
          id,
          world: structuredClone(engine.world),
          botPlayerId: active.id,
          difficulty: botDifficulty,
        };
        try {
          worker.postMessage(request);
          // Watchdog: terminate a stalled worker before running a fast fallback so
          // the browser never runs two heavy HARD searches simultaneously.
          botRequestTimerRef.current = window.setTimeout(() => {
            botRequestTimerRef.current = null;
            if (botRequestKeyRef.current !== key) return;
            botRequestKeyRef.current = null;
            botRequestSeqRef.current += 1;
            if (botWorkerRef.current === worker) botWorkerRef.current = null;
            worker.terminate();
            const current = engineRef.current;
            if (!current || current.phase !== 'PLAYING' || !current.activePlayer.isBot) return;
            const fallback =
              chooseBotPlacement(current.world, current.activePlayer.id, 'MEDIUM') ??
              (() => {
                const pt = pickAutoDropPoint(current.world, current.world.turnNumber * 37 + 1, 'STANDARD');
                return pt ? { xFp: pt.x, yFp: pt.y, variantId: 'STANDARD' as const, expectedSnaps: 0 } : null;
              })();
            if (fallback) {
              executeOfflinePlacementRef.current(fallback.xFp, fallback.yFp, fallback.variantId);
            }
          }, 5000);
          return;
        } catch {
          botRequestKeyRef.current = null;
        }
      }

      const move = chooseBotPlacement(engine.world, active.id, botDifficulty);
      if (move) executeOfflinePlacementRef.current(move.xFp, move.yFp, move.variantId);
    }, 450);

    return () => window.clearTimeout(timer);
  }, [
    inMatchMode,
    engine,
    botTurnNumber,
    botActiveIndex,
    botPhase,
    botAnimating,
    botDifficulty,
    spawnBotWorker,
  ]);

  const toggleMute = () => {
    soundEngine.muted = !muted;
    setMuted(!muted);
  };

  const recordMatchProgress = useCallback(
    (opts: { won: boolean; online: boolean; zeroSnap: boolean }) => {
      updateProgression((prev) => {
        const xpGain = opts.won ? 120 : 40;
        const goldGain = opts.won ? 150 : 50;
        const diamondGain = opts.won ? 10 : 0;
        const next = applyXpAndRewards(
          {
            ...prev,
            gamesPlayed: prev.gamesPlayed + 1,
            gamesWon: prev.gamesWon + (opts.won ? 1 : 0),
            zeroSnapWins: prev.zeroSnapWins + (opts.won && opts.zeroSnap ? 1 : 0),
            onlineWins: prev.onlineWins + (opts.won && opts.online ? 1 : 0),
            dailyChallengeProgress: Math.min(
              prev.dailyChallengeTarget,
              prev.dailyChallengeProgress + 1
            ),
            dailyTasks: prev.dailyTasks.map((t) => {
              let inc = 0;
              if (t.metric === 'GAMES_PLAYED') inc = 1;
              else if (t.metric === 'GAMES_WON' && opts.won) inc = 1;
              else if (t.metric === 'ZERO_SNAP_WIN' && opts.won && opts.zeroSnap) inc = 1;
              else if (t.metric === 'ONLINE_GAMES' && opts.online) inc = 1;
              return { ...t, progress: Math.min(t.target, t.progress + inc) };
            }),
          },
          { xp: xpGain, gold: goldGain, diamonds: diamondGain }
        );
        return next;
      });
      updateProfileExtras({
        recentMatch: {
          opponent: opts.online ? 'Online Rival' : 'Local Arena',
          arena: `${surface} Arena`,
          won: opts.won,
          goldEarned: opts.won ? 150 : 50,
          timestamp: Date.now(),
        },
      });
    },
    [updateProgression, updateProfileExtras, surface]
  );
  recordMatchProgressRef.current = recordMatchProgress;

  // Authoritative pre-match intro: avatars, 10s countdown, READY on both
  // devices, and server-owned auto-ready at 1 second left.
  if (inMatchMode === 'ONLINE' && remoteSnap?.phase === 'STARTING') {
    const client = remoteClientRef.current;
    return (
      <MatchStartIntro
        snapshot={remoteSnap}
        myUserId={client?.userId ?? ''}
        serverNowMs={startNowMs}
        readyPending={startReadyPending}
        onReady={() => {
          if (!client || startReadyPending) return;
          setStartReadyPending(true);
          void client
            .sendMatchReady(true, remoteSnap.startRoundId)
            .finally(() => setStartReadyPending(false));
        }}
        onCancel={() => {
          if (!client) return;
          setStartReadyPending(false);
          void client.leaveLobby().then((left) => {
            if (!left) return;
            setRemoteSnap(null);
            setInMatchMode('NONE');
            setActiveTab('ROOMS');
          });
        }}
        onSendQuickChat={sendQuickChat}
        quickChatSenderName={quickChatSenderName}
        quickChatEmoteId={remoteEmote?.emoteId ?? null}
      />
    );
  }

  // While the forfeit request is in flight, show a terminal pending screen.
  // No board, pause button, or second forfeit is reachable during this state.
  if (inMatchMode === 'ONLINE' && forfeitPending) {
    return (
      <MatchResultScreen
        result={null}
        players={remoteSnap?.players ?? []}
        myUserId={remoteClientRef.current?.userId ?? null}
        pending
        pendingMessage={
          forfeitError
            ? 'The arena did not confirm the forfeit. Retry, or return to the match.'
            : 'Ending the match on both devices...'
        }
        pendingActionLabel={forfeitError ? 'RETRY FORFEIT' : undefined}
        exitLabel={forfeitError ? 'BACK TO MATCH' : undefined}
        onRematch={() => void submitForfeit()}
        onExit={() => {
          if (!forfeitError) return;
          setForfeitPending(false);
          setForfeitError(false);
        }}
        onSendQuickChat={sendQuickChat}
        quickChatSenderName={quickChatSenderName}
        quickChatEmoteId={remoteEmote?.emoteId ?? null}
      />
    );
  }

  // A declared winner is terminal. This screen wins over every match view so
  // a delayed snapshot can never return either device to a finished board.
  if (inMatchMode === 'ONLINE' && (onlineResult || remoteSnap?.phase === 'FINISHED')) {
    const myId = remoteClientRef.current?.userId ?? null;
    const opponent = (remoteSnap?.players ?? []).find(
      (p) => p.id !== myId && !p.isBot
    );
    const opponentGone = Boolean(opponent && !opponent.connected);
    const exitFinishedMatch = () => {
      remoteClientRef.current?.disconnect();
      setOnlineResult(null);
      onlineResultRef.current = null;
      onlineResultRecordedRef.current = false;
      setRemoteSnap(null);
      setInMatchMode('NONE');
    };

    return (
      <MatchResultScreen
        result={onlineResult}
        players={remoteSnap?.players ?? []}
        myUserId={myId}
        playerLevel={progression.level}
        pending={!onlineResult}
        rematchDisabled={opponentGone}
        rematchNote={
          opponentGone
            ? 'Your opponent has left the arena, so a rematch cannot start.'
            : null
        }
        onRematch={() => {
          if (opponentGone) return;
          // Keep the result visible until the server confirms the new STARTING
          // round. A failed request therefore cannot drop the player to a board.
          setStartReadyPending(false);
          remoteClientRef.current?.sendRematch();
        }}
        onExit={exitFinishedMatch}
        onSendQuickChat={sendQuickChat}
        quickChatSenderName={quickChatSenderName}
        quickChatEmoteId={remoteEmote?.emoteId ?? null}
      />
    );
  }

  // =========================================================================
  // ACTIVE MATCH VIEW (85%+ Sunlit Table, Zero Bottom Nav Bar — Mockup 2)
  // =========================================================================
  if (inMatchMode === 'OFFLINE' && engine) {
    const activePlayer = engine.activePlayer;
    const canHumanInteract =
      engine.phase === 'PLAYING' && !engine.isAnimatingTurn && !activePlayer.isBot;

    return (
      <div className="mrg-match-shell">
        <ActiveMatchHUD
          players={engine.players}
          activePlayerIndex={engine.activePlayerIndex}
          totalMagnets={engine.config.magnetsPerPlayer}
          turnLabel={`${activePlayer.name.toUpperCase()}'S TURN`}
          timerSec={localTimerSec}
          turnPaused={showPauseModal}
          isMyTurn={!activePlayer.isBot}
          statusBanner={
            activePlayer.isBot && !engine.isAnimatingTurn
              ? `${activePlayer.name} is thinking...`
              : statusBanner
          }
          footerLabel={`${engine.players.length}P Pass & Play — ${engine.config.ropeSize} Arena — Classic Rules`}
          canSlowMo={Boolean(lastSnapKeyframes && !engine.isAnimatingTurn)}
          onSlowMo={() => {
            if (!lastSnapKeyframes) return;
            interpolatorRef.current.start(lastSnapKeyframes, 0.35);
            setStatusBanner('0.35x Slow-Motion Snap Replay');
            forceUpdate();
          }}
          onPause={() => setShowPauseModal(true)}
          onChatOrMute={toggleMute}
          muted={muted}
        />

        <ArenaCanvas
          world={engine.world}
          surface={engine.config.surface}
          interpolator={interpolatorRef.current}
          juiceAnimator={juiceRef.current}
          activePlayerColor={activePlayer.color}
          activePlayerIndex={engine.activePlayerIndex}
          canInteract={canHumanInteract}
          selectedVariant="STANDARD"
          players={engine.players}
          playerColors={playerColors}
          validateCandidate={(xFp, yFp, variantId) =>
            engine.validateCandidate(xFp, yFp, variantId)
          }
          onPlaceMagnet={(xFp, yFp, variantId) =>
            executeOfflinePlacement(xFp, yFp, variantId)
          }
          isCoarsePointer={modality.isCoarsePointer}
          drawRopeMode={drawRopeMode && engine.world.magnets.length === 0}
          onRopeDrawn={(pointsFp) => {
            engine.world.rope = createCustomRopeState(pointsFp, engine.config.ropeSize);
            setDrawRopeMode(false);
            setStatusBanner('Custom rope shaped! Drag inside to place.');
            forceUpdate();
          }}
          onPlaybackComplete={handleOfflinePlaybackComplete}
          onCollectedStoneLanded={handleCollectedStoneLanded}
          onCollectionComplete={finalizeOfflineTurn}
        />

        {engine.world.magnets.length === 0 && !engine.winner && (
          <button
            type="button"
            className="btn-gold"
            onClick={() => {
              setDrawRopeMode((d) => !d);
              setStatusBanner(
                !drawRopeMode
                  ? 'Draw a closed loop on the table to shape the rope!'
                  : `${activePlayer.name}'s turn! Drag inside the rope.`
              );
            }}
            style={{
              position: 'absolute',
              bottom: 'max(96px, env(safe-area-inset-bottom, 96px))',
              left: '50%',
              transform: 'translateX(-50%)',
              zIndex: 22,
              padding: '7px 16px',
              fontSize: '0.78rem',
              borderRadius: '999px',
              boxShadow: '0 6px 16px rgba(0,0,0,0.45)',
            }}
          >
            {drawRopeMode ? '✕ Cancel Draw' : '✏️ Draw Rope Shape'}
          </button>
        )}

        {showPauseModal && (
          <div
            className="mrg-modal-layer"
            style={{
              position: 'absolute',
              inset: 0,
              zIndex: 40,
              background: 'rgba(18, 10, 5, 0.72)',
              backdropFilter: 'blur(6px)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '20px',
            }}
          >
            <div
              className="parchment-card"
              style={{ width: '100%', maxWidth: '340px', padding: '24px', textAlign: 'center', display: 'flex', flexDirection: 'column', gap: '12px' }}
            >
              <h2 style={{ fontFamily: "'Cinzel', Georgia, serif" }}>MATCH PAUSED</h2>
              <button type="button" className="btn-gold" onClick={() => setShowPauseModal(false)}>
                RESUME MATCH
              </button>
              <button
                type="button"
                className="btn-cream"
                onClick={() => {
                  setShowPauseModal(false);
                  engine.resetRematch();
                  setLastSnapKeyframes(null);
                  setStatusBanner(`Reset! ${engine.activePlayer.name}'s turn.`);
                  forceUpdate();
                }}
              >
                RESTART MATCH
              </button>
              <button
                type="button"
                className="btn-cream"
                onClick={() => {
                  setShowPauseModal(false);
                  setInMatchMode('NONE');
                }}
              >
                EXIT TO TABLE HUB
              </button>
            </div>
          </div>
        )}

        {engine.phase === 'FINISHED' && engine.winner && !engine.isAnimatingTurn && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              zIndex: 45,
              background: 'rgba(18, 10, 5, 0.78)',
              backdropFilter: 'blur(8px)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '20px',
            }}
          >
            <div
              className="parchment-card"
              style={{ width: '100%', maxWidth: '360px', padding: '26px', textAlign: 'center', display: 'flex', flexDirection: 'column', gap: '12px' }}
            >
              <div style={{ fontSize: '0.75rem', fontWeight: 800, color: '#2f8a57', letterSpacing: '0.08em' }}>
                VICTORY
              </div>
              <h2 style={{ fontFamily: "'Cinzel', Georgia, serif", fontSize: '1.6rem' }}>
                {engine.winner.name} Wins!
              </h2>
              <p style={{ fontSize: '0.84rem', color: 'var(--ink-muted)' }}>
                First to clear all magnets from their reserve tower.
              </p>
              <button
                type="button"
                className="btn-copper"
                onClick={() => {
                  interpolatorRef.current = new KeyframeInterpolator();
                  juiceRef.current.reset();
                  pendingOfflineOutcomeRef.current = null;
                  setLastSnapKeyframes(null);
                  engine.resetRematch();
                  setStatusBanner(`Rematch! ${engine.activePlayer.name}'s turn.`);
                  forceUpdate();
                }}
              >
                INSTANT REMATCH
              </button>
              <button type="button" className="btn-cream" onClick={() => setInMatchMode('NONE')}>
                BACK TO HOME HUB
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  if (inMatchMode === 'ONLINE' && remoteSnap) {
    const myId = remoteClientRef.current.userId;
    const isMyTurn = remoteSnap.phase === 'PLAYING' && remoteSnap.activePlayerId === myId;
    const activeIdx = Math.max(
      0,
      remoteSnap.players.findIndex((p) => p.id === remoteSnap.activePlayerId)
    );
    const activeOnlinePlayer = remoteSnap.players[activeIdx];
    const rejoinEntries = Object.entries(remoteSnap.rejoinDeadlines ?? {}).sort(
      (a, b) => a[1] - b[1]
    );
    const rejoinPlayerId = rejoinEntries[0]?.[0] ?? null;
    const rejoinPlayer = rejoinPlayerId
      ? remoteSnap.players.find((p) => p.id === rejoinPlayerId)
      : null;
    const turnPaused =
      remoteSnap.phase === 'PLAYING' &&
      remoteSnap.config.turnTimerSec > 0 &&
      !activeOnlinePlayer?.connected;
    const connectionBanner =
      rejoinPlayer && rejoinCountdownSec !== null
        ? turnPaused
          ? `Turn paused — ${rejoinPlayer.name} has ${formatCountdown(rejoinCountdownSec)} to rejoin.`
          : `Waiting for ${rejoinPlayer.name} — ${formatCountdown(rejoinCountdownSec)} to rejoin or forfeit.`
        : null;
    return (
      <div className="mrg-match-shell">
        <ActiveMatchHUD
          players={remoteSnap.players}
          activePlayerIndex={activeIdx}
          totalMagnets={remoteSnap.config.magnetsPerPlayer}
          turnLabel={isMyTurn ? 'YOUR TURN' : `${activeOnlinePlayer?.name ?? 'OPPONENT'}'S TURN`}
          timerSec={turnPaused ? null : undefined}
          timerDeadlineMs={turnPaused ? null : remoteSnap.turnDeadlineMs}
          getServerNowMs={getServerNowMs}
          turnPaused={turnPaused}
          isMyTurn={isMyTurn}
          rejoinCountdownSec={rejoinCountdownSec}
          statusBanner={connectionBanner ?? statusBanner}
          footerLabel={`Online — ${remoteSnap.config.ropeSize} Arena — Classic Rules`}
          latencyMs={relayRttMs}
          canSlowMo={false}
          onSlowMo={() => {}}
          onPause={() => setShowPauseModal(true)}
          onChatOrMute={toggleMute}
          muted={muted}
          onSendQuickChat={sendQuickChat}
        quickChatSenderName={quickChatSenderName}
        quickChatEmoteId={remoteEmote?.emoteId ?? null}
      />

        <ArenaCanvas
          world={remoteSnap.worldState}
          surface={remoteSnap.config.surface}
          interpolator={interpolatorRef.current}
          juiceAnimator={juiceRef.current}
          activePlayerColor={activeOnlinePlayer?.color ?? '#c89b54'}
          activePlayerIndex={activeIdx}
          canInteract={Boolean(isMyTurn && !turnPaused)}
          selectedVariant="STANDARD"
          opponentDrag={remoteDrag}
          players={remoteSnap.players}
          playerColors={playerColors}
          validateCandidate={(xFp, yFp, variantId) =>
            validatePlacement(remoteSnap.worldState, { x: xFp, y: yFp }, variantId)
          }
          onPlaceMagnet={(xFp, yFp, variantId) => {
            setStatusBanner('Placing magnet — syncing...');
            remoteClientRef.current?.sendPlaceMagnet(
              remoteSnap.currentTurn,
              xFp,
              yFp,
              computeSyncStateHash(remoteSnap.worldState),
              variantId
            );
          }}
          onDragPreview={(xFp, yFp, active) =>
            remoteClientRef.current?.sendDragPreview(remoteSnap.currentTurn, xFp, yFp, active)
          }
          isCoarsePointer={modality.isCoarsePointer}
          onPlaybackComplete={() => {
            const snapInfo = pendingOnlineSnapRef.current;
            pendingOnlineSnapRef.current = null;
            if (snapInfo && snapInfo.stones.length > 0) {
              const anchor = getReserveAnchorForPlayer(snapInfo.playerIndex, TABLE_Y_SCALE);
              juiceRef.current.startSnapCollection(
                snapInfo.stones,
                anchor.x,
                anchor.y,
                snapInfo.playerIndex,
                TABLE_Y_SCALE
              );
            }
            forceUpdate();
          }}
          onCollectedStoneLanded={() => {
            soundEngine.playDrop();
            triggerHaptic('LIGHT');
          }}
          onCollectionComplete={forceUpdate}
        />

        {showPauseModal && !showForfeitConfirm && (
          <div
            className="mrg-modal-layer"
            style={{
              position: 'absolute',
              inset: 0,
              zIndex: 40,
              background: 'rgba(18, 10, 5, 0.72)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '20px',
            }}
          >
            <div className="parchment-card" style={{ width: '100%', maxWidth: '320px', padding: '22px', textAlign: 'center', display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <h3>ONLINE MATCH</h3>
              <p style={{ margin: 0, fontSize: '0.78rem', color: '#6b4f31', lineHeight: 1.45 }}>
                Exit temporarily and rejoin later, or forfeit to end the match.
              </p>
              <button type="button" className="btn-gold" onClick={() => setShowPauseModal(false)}>
                RESUME
              </button>
              <button
                type="button"
                className="btn-cream"
                onClick={() => {
                  remoteClientRef.current?.exitToHub();
                  setRemoteSnap(null);
                  setShowPauseModal(false);
                  setInMatchMode('NONE');
                }}
              >
                EXIT TO HUB (CAN REJOIN)
              </button>
              <button
                type="button"
                className="btn-danger"
                onClick={() => setShowForfeitConfirm(true)}
              >
                LEAVE &amp; FORFEIT
              </button>
            </div>
          </div>
        )}

        {showPauseModal && showForfeitConfirm && (
          <div
            className="mrg-modal-layer"
            style={{
              position: 'absolute',
              inset: 0,
              zIndex: 41,
              background: 'rgba(18, 10, 5, 0.82)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '20px',
            }}
          >
            <div className="parchment-card" style={{ width: '100%', maxWidth: '320px', padding: '22px', textAlign: 'center', display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <h3>FORFEIT MATCH?</h3>
              <p style={{ margin: 0, fontSize: '0.8rem', color: '#7d2b1b', lineHeight: 1.45 }}>
                This ends the match now and gives the win to your opponent. You cannot rejoin this match.
              </p>
              <button
                type="button"
                className="btn-cream"
                onClick={() => setShowForfeitConfirm(false)}
              >
                NO, GO BACK
              </button>
              <button
                type="button"
                className="btn-danger"
                disabled={forfeitPending}
                onClick={() => void submitForfeit()}
              >
                {forfeitPending ? 'ENDING MATCH...' : 'YES, FORFEIT'}
              </button>
            </div>
          </div>
        )}

      </div>
    );
  }

  const dailyBadgeCount =
    (progression.loginClaimedToday ? 0 : 1) +
    progression.dailyTasks.filter((t) => t.progress >= t.target && !t.claimed).length;

  // =========================================================================
  // MENU HUB SHELL (5-Tab Bottom Bar on Mobile / Left Rail on Desktop)
  // =========================================================================
  return (
    <div className="mrg-shell">
      <SkyIslandBackdrop />
      {updateAvailable && (
        <div className="mrg-update-toast" role="status">
          <span>New version ready</span>
          <button type="button" onClick={() => window.location.reload()}>
            REFRESH
          </button>
        </div>
      )}
      <BottomNavBar
        activeTab={activeTab}
        dailyBadgeCount={dailyBadgeCount}
        onSelectTab={(tab) => {
          if (tab === 'ROOMS' && !requireGoogleForOnline('Private Custom Rooms')) {
            return;
          }
          setActiveTab(tab);
        }}
        onExit={() => setShowIntro(true)}
      />

      <main
        ref={mainRef}
        className={activeTab === 'PLAY' ? 'mrg-main' : 'mrg-main mrg-main--tab'}
      >
        {/* Keep Home mounted so returning from any tab is instant with zero flicker or image re-decode. */}
        <div
          style={{ display: activeTab === 'PLAY' ? 'contents' : 'none' }}
          aria-hidden={activeTab !== 'PLAY'}
        >
          <HomeHubScreen
            playerName={playerName}
            avatarUrl={authUser?.avatarUrl}
            ropeSize={ropeSize}
            surface={surface}
            turnTimerSec={turnTimerSec}
            progression={progression}
            onChangeRopeSize={setRopeSize}
            onChangeTurnTimer={setTurnTimerSec}
            onOpenOfflineSetup={() => setShowOfflineSetup(true)}
            onQuickStartPassAndPlay={quickStartPassAndPlay}
            onStartQuickMatch={() => void handleQuickMatch()}
            onCreatePrivateRoom={() => void handleCreatePrivateRoom()}
            onJoinRoomCode={(code) => void handleJoinByCode(code)}
            onClaimDailyChallenge={() =>
              updateProgression((prev) => {
                if (prev.dailyChallengeClaimed || prev.dailyChallengeProgress < prev.dailyChallengeTarget) {
                  return prev;
                }
                return applyXpAndRewards(
                  { ...prev, dailyChallengeClaimed: true },
                  { xp: 300, gold: 500, diamonds: 50 }
                );
              })
            }
            onMarkNotificationsRead={() =>
              updateProgression((prev) => ({
                ...prev,
                notifications: prev.notifications.map((n) => ({ ...n, read: true })),
              }))
            }
            pendingInvites={pendingInvites}
            onAcceptInvite={(inv) => void handleAcceptInvite(inv)}
            onDeclineInvite={(inv) => void handleDeclineInvite(inv)}
            onToggleSound={() =>
              updateProgression((prev) => ({ ...prev, soundEnabled: !prev.soundEnabled }))
            }
            onToggleHaptics={() =>
              updateProgression((prev) => ({ ...prev, hapticsEnabled: !prev.hapticsEnabled }))
            }
            onOpenProfile={() => setActiveTab('PROFILE')}
            statusMessage={hubStatus}
          />
        </div>

        {activeTab === 'ROOMS' && (
          remoteSnap && remoteSnap.phase === 'LOBBY' ? (
            <PrivateLobbyScreen
              snapshot={remoteSnap}
              myUserId={remoteClientRef.current.userId ?? ''}
              myLevel={progression.level}
              onBack={() => {
                if (remoteClientRef.current) void remoteClientRef.current.leaveLobby();
                setRemoteSnap(null);
              }}
              onToggleReady={(r) => remoteClientRef.current?.sendReady(r)}
              onUpdateConfig={(patch) => remoteClientRef.current?.sendUpdateConfig(patch)}
              onStartMatch={() => remoteClientRef.current?.sendStartMatch()}
              onSendEmote={sendQuickChat}
              incomingEmote={remoteEmote}
            />
          ) : (
            <div className="mrg-container">
              <h1 className="hero-title-gold" style={{ fontSize: '1.5rem', textAlign: 'center' }}>
                PRIVATE ROOMS
              </h1>
              <div className="parchment-card" style={{ padding: '18px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <button type="button" className="btn-copper" onClick={() => void handleCreatePrivateRoom()}>
                  CREATE NEW PRIVATE ROOM
                </button>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <input
                    placeholder="ENTER 6-CHAR CODE"
                    value={joinInput}
                    onChange={(e) => setJoinInput(e.target.value.toUpperCase())}
                    maxLength={6}
                    style={{
                      flex: 1,
                      background: '#fffaf2',
                      border: '1.5px solid var(--cream-border)',
                      borderRadius: '10px',
                      padding: '10px 12px',
                      fontWeight: 800,
                      letterSpacing: '0.14em',
                      color: 'var(--ink-dark)',
                    }}
                  />
                  <button
                    type="button"
                    className="btn-gold"
                    onClick={() => void handleJoinByCode(joinInput)}
                  >
                    JOIN
                  </button>
                </div>
                {hubStatus && (
                  <div style={{ fontSize: '0.82rem', color: 'var(--ink-muted)', textAlign: 'center' }}>
                    {hubStatus}
                  </div>
                )}
              </div>
            </div>
          )
        )}

        <Suspense
          fallback={
            <div
              className="mrg-container"
              style={{
                minHeight: '50vh',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--ink-muted)',
                fontWeight: 700,
              }}
            >
              Loading...
            </div>
          }
        >
        {activeTab === 'SOLO' && (
          <SoloScreen
            progression={progression}
            onClaimLoginReward={() =>
              updateProgression((prev) => {
                if (prev.loginClaimedToday) return prev;
                const dayIdx = (prev.loginStreak - 1) % 7;
                const reward = LOGIN_REWARDS_7DAY[dayIdx];
                return applyXpAndRewards(
                  { ...prev, loginClaimedToday: true },
                  { xp: 60, gold: reward.gold, diamonds: reward.diamonds }
                );
              })
            }
            onClaimTask={(taskId) =>
              updateProgression((prev) => {
                const target = prev.dailyTasks.find((t) => t.id === taskId);
                if (!target || target.claimed || target.progress < target.target) return prev;
                return applyXpAndRewards(
                  {
                    ...prev,
                    dailyTasks: prev.dailyTasks.map((t) =>
                      t.id === taskId ? { ...t, claimed: true } : t
                    ),
                  },
                  {
                    xp: target.rewardXp,
                    gold: target.rewardGold,
                    diamonds: target.rewardDiamonds,
                  }
                );
              })
            }
            onPlayBot={(d) => {
              recordMatchProgress({ won: false, online: false, zeroSnap: false });
              startBotMatch(d);
            }}
            onPlayDailyPuzzle={() => void handleDailyPuzzle()}
            onGoToPlay={() => setActiveTab('PLAY')}
            onOpenCustomize={() => setActiveTab('COLLECTION')}
          />
        )}

        {activeTab === 'RANKS' && <RankLadderScreen playerLevel={progression.level} />}

        {activeTab === 'ACHIEVEMENTS' && (
          <AchievementsScreen
            progression={progression}
            unlockedSkinsCount={magnetSkins.unlocked.length}
            bestStreak={profileExtras.bestStreak}
            hasGoogleAuth={authUser?.provider === 'GOOGLE'}
            privateRoomsHosted={profileExtras.privateRoomsHosted}
            invitesSent={profileExtras.invitesSent}
          />
        )}

        {activeTab === 'COLLECTION' && (
          <CollectionScreen
            surface={surface}
            onSelectSurface={setSurface}
            equippedSkin={magnetSkins.equipped}
            unlockedSkins={magnetSkins.unlocked}
            gold={progression.gold}
            diamonds={progression.diamonds}
            onEquipSkin={(skinId) => {
              const next: MagnetSkinsState = { ...magnetSkins, equipped: skinId };
              setMagnetSkins(next);
              saveMagnetSkinsState(next);
              setActiveMagnetSkin(skinId);
              setStatusBanner('Magnet skin equipped!');
            }}
            onUnlockSkin={(skinId) => {
              const skin = MAGNET_SKINS.find((s) => s.id === skinId);
              if (!skin) return;
              if (progression.gold < skin.costGold || progression.diamonds < skin.costDiamonds) {
                setStatusBanner('Not enough Gold or Diamonds yet!');
                return;
              }
              updateProgression((prev) => ({
                ...prev,
                gold: prev.gold - skin.costGold,
                diamonds: prev.diamonds - skin.costDiamonds,
              }));
              const unlocked = magnetSkins.unlocked.includes(skinId)
                ? magnetSkins.unlocked
                : [...magnetSkins.unlocked, skinId];
              const next: MagnetSkinsState = { equipped: skinId, unlocked };
              setMagnetSkins(next);
              saveMagnetSkinsState(next);
              setActiveMagnetSkin(skinId);
              setStatusBanner(`Unlocked & equipped ${skin.name}!`);
            }}
          />
        )}

        {activeTab === 'PROFILE' && (
          <ProfileScreen
            playerName={playerName}
            authUser={authUser}
            progression={progression}
            profileExtras={profileExtras}
            unlockedSkinsCount={magnetSkins.unlocked.length}
            onSaveName={(name) => {
              setPlayerName(name);
              if (authUser?.provider === 'GOOGLE' && remoteClientRef.current) {
                void remoteClientRef.current.updateProfileName(name).catch(() => {});
              }
            }}
            onUpdateExtras={updateProfileExtras}
            onToggleSound={() => {
              const nextSound = !progression.soundEnabled;
              soundEngine.muted = !nextSound;
              setMuted(!nextSound);
              updateProgression((prev) => ({ ...prev, soundEnabled: nextSound }));
            }}
            onToggleNotifications={() =>
              updateProgression((prev) => ({ ...prev, hapticsEnabled: !prev.hapticsEnabled }))
            }
            onClaimDailyReward={() =>
              updateProgression((prev) => {
                if (prev.loginClaimedToday) return prev;
                const dayIdx = (prev.loginStreak - 1) % 7;
                const reward = LOGIN_REWARDS_7DAY[dayIdx];
                return applyXpAndRewards(
                  { ...prev, loginClaimedToday: true },
                  { xp: 60, gold: reward.gold, diamonds: reward.diamonds }
                );
              })
            }
            onViewAllAchievements={() => setActiveTab('ACHIEVEMENTS')}
            onInviteFriend={() => {
              updateProfileExtras({
                invitesSent: profileExtras.invitesSent + 1,
                privateRoomsHosted: profileExtras.privateRoomsHosted + 1,
              });
              void handleCreatePrivateRoom();
            }}
            onInvitePlayer={(userId, username) => {
              updateProfileExtras({
                invitesSent: profileExtras.invitesSent + 1,
                privateRoomsHosted: profileExtras.privateRoomsHosted + 1,
              });
              void handleInvitePlayer(userId, username);
            }}
            onShareProfile={() => {
              updateProfileExtras({ invitesSent: profileExtras.invitesSent + 1 });
              const shareText = `Challenge ${playerName} (Lv. ${progression.level}) in Magnetic Rope Game! ${window.location.origin}`;
              if (navigator.share) {
                void navigator.share({ title: 'Magnetic Rope Game', text: shareText, url: window.location.origin }).catch(() => {});
              } else if (navigator.clipboard?.writeText) {
                void navigator.clipboard.writeText(shareText).catch(() => {});
                setStatusBanner('Profile link copied to clipboard!');
              }
            }}
            onOpenCustomize={() => setActiveTab('COLLECTION')}
            onGoogleCredential={(cred) => void handleGoogleCredential(cred)}
            onLogout={handleLogout}
            onDeleteAccount={() => {
              localStorage.clear();
              handleLogout();
              window.location.reload();
            }}
          />
        )}
        </Suspense>
      </main>

      {showIntro && <OpeningIntro onComplete={() => setShowIntro(false)} />}

      {rankUpReveal && (
        <RankUpRevealModal
          rank={rankUpReveal}
          headline="RANK UP!"
          onClose={() => setRankUpReveal(null)}
        />
      )}

      {showOfflineSetup && (
        <OfflineSetupModal
          initialRopeSize={ropeSize}
          initialSurface={surface}
          initialMagnets={magnetsPerPlayer}
          initialTurnTimerSec={turnTimerSec > 0 ? turnTimerSec : 25}
          onStart={startOfflineMatch}
          onClose={() => setShowOfflineSetup(false)}
        />
      )}

      {isMatchmaking && (
        <MatchmakingOverlay
          playerName={playerName}
          avatarUrl={authUser?.avatarUrl}
          ropeSize={ropeSize}
          onCancel={() => void handleCancelMatchmaking()}
        />
      )}

      {authGateMode !== 'NONE' && (
        <AuthGateModal
          mode={authGateMode}
          initialName={playerName}
          reasonMessage={authGateReason}
          busy={authBusy}
          error={authStatus}
          onGoogleCredential={(cred) => void handleGoogleCredential(cred)}
          onSkipOffline={() => {
            setAuthGateMode('NONE');
            setAuthGateReason(null);
            setAuthStatus(null);
          }}
          onSaveName={(name) => void handleSaveProfileName(name)}
        />
      )}
    </div>
  );
};
