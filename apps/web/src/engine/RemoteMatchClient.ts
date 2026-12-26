import type {
  MatchOverPayload,
  PlaceInputAcceptedPayload,
  RoomConfig,
  RoomSnapshotPayload,
  TurnSimulationPayload,
  WsEnvelope,
} from '@mrg/shared';
import { computeSyncStateHash, startReadyKey } from '@mrg/shared';
import { type MagnetVariantId } from '@mrg/physics';
import { isEmoteStale, parseEmoteFrame } from './emoteSync';
import { checkSnapshotOrder } from './stateSync';
import { nextPollDelayMs } from './pollSchedule';
import type { PhysicsWorkerRequest, PhysicsWorkerResponse } from '../workers/physicsWorker';

export interface RemoteClientCallbacks {
  onSnapshot: (snap: RoomSnapshotPayload) => void;
  onSimulation: (sim: TurnSimulationPayload) => void;
  onTurnStart: (turn: { turn: number; activePlayerId: string; turnDeadlineMs: number | null }) => void;
  onOpponentDrag: (drag: { playerId: string; xFp: number; yFp: number; active: boolean; isValid: boolean }) => void;
  onMatchOver: (over: MatchOverPayload) => void;
  onActionRejected: (reason: string) => void;
  onConnectionStatus: (msg: string) => void;
  onEmote?: (emote: { id?: string; playerId: string; emoteId: string; ts?: number }) => void;
}

interface RoomActionResponse {
  ok?: boolean;
  snapshot?: RoomSnapshotPayload;
  simulation?: TurnSimulationPayload | null;
  matchOver?: MatchOverPayload | null;
  error?: string;
}

export interface AuthUserProfile {
  id: string;
  playerUid?: string | null;
  username: string;
  country?: string | null;
  avatarUrl?: string | null;
  mmr: number;
  wins: number;
  losses: number;
  provider: 'GUEST' | 'GOOGLE';
  profileComplete?: boolean;
}

const SESSION_KEY = 'mrg_auth_session';
const ACTIVE_ROOM_KEY = 'mrg_active_room';
const CF_RELAY_URL = 'wss://magnetic-rope-ws.ansuyaprasadthapliyal.workers.dev';

export interface SavedRoomSession {
  wsUrl: string;
  roomToken: string;
  roomCode?: string;
  roomId?: string;
}

export class RemoteMatchClient {
  private apiBase: string;
  private authToken: string | null = null;
  public userId: string | null = null;
  public username: string | null = null;
  public user: AuthUserProfile | null = null;
  private ws: WebSocket | null = null;
  private relayWs: WebSocket | null = null;
  private relaySeq = 0;
  private relayAuthenticated = false;
  private relayPingTimer: number | null = null;
  private lastRelayRttMs: number | null = null;
  private lastRelayPongAt = 0;
  private relaySessionId: string | null = null;
  private lastRelaySeq = 0;
  private relayReconnectTimer: number | null = null;
  private relayReconnectAttempt = 0;
  private relayShouldReconnect = false;
  private serverClockOffsetMs: number | null = null;
  private pendingPlaceBody: {
    turn: number;
    xFp: number;
    yFp: number;
    variantId: string;
  } | null = null;
  private placeFallbackTimer: number | null = null;
  private lastDragSent = 0;
  private activeRoomId: string | null = null;
  private activeRoomToken: string | null = null;
  private activeCallbacks: RemoteClientCallbacks | null = null;
  private pollTimer: number | null = null;
  private polling = false;
  private useHttpTransport = false;
  private lastSimTurn = 0;
  private lastTurnSeen = 0;
  private lastPhaseSeen: string | null = null;
  private lastPlayersSeen = 0;
  private lastReadyMaskSeen = '';
  private lastDeadlineSeen: string | null = null;
  private lastConnectionsSeen = '';
  private lastRejoinSeen = '';
  private lastStartSeen = '';
  private lastMatchSeq = -1;
  private lastMatchOver: MatchOverPayload | null = null;
  private matchOverEmitted = false;
  private pollInFlight = false;
  private placeInFlight = false;
  private placeSentAtMs = 0;
  private consecutivePollFailures = 0;
  private lastSnapshot: RoomSnapshotPayload | null = null;
  private predictedSimTurn: number | null = null;
  private predictedSimHash: string | null = null;
  private lastEmoteSeenKey = '';
  private lastEmoteSyncKey = '';
  private hasSeededPolledEmote = false;
  private emoteSessionStartMs = 0;
  private onlineListener: (() => void) | null = null;
  private visibilityListener: (() => void) | null = null;
  private rtcPc: RTCPeerConnection | null = null;
  private rtcChannel: RTCDataChannel | null = null;
  private rtcFallbackTimer: number | null = null;
  private rtcOfferedRoomId: string | null = null;
  private predictionWorker: Worker | null = null;
  private predictionSeq = 0;
  private pendingPrediction: { id: number; turn: number } | null = null;

  getRelayRttMs(): number | null {
    return this.lastRelayRttMs;
  }

  getServerNowMs(): number {
    return Date.now() + (this.serverClockOffsetMs ?? 0);
  }

  private rejoinStateKey(snap: RoomSnapshotPayload): string {
    return Object.entries(snap.rejoinDeadlines ?? {})
      .map(([id, deadline]) => `${id}:${deadline}`)
      .sort()
      .join('|');
  }

  /** Terminal lock: no later relay frame may put a finished match back in play. */
  lockFinishedMatch(): void {
    this.lastPhaseSeen = 'FINISHED';
    this.matchOverEmitted = true;
    this.relayShouldReconnect = false;
    this.stopRelayReconnect();
    this.stopRelayPing();
    this.closeWebRtc();
    if (this.relayWs) {
      this.relayWs.onclose = null;
      this.relayWs.close();
      this.relayWs = null;
    }
  }

  private updateServerClock(sentAt: number, serverTs: number): void {
    if (!Number.isFinite(sentAt) || !Number.isFinite(serverTs)) return;
    const rtt = Math.max(0, Date.now() - sentAt);
    const measured = serverTs - sentAt - rtt / 2;
    this.serverClockOffsetMs =
      this.serverClockOffsetMs === null
        ? measured
        : this.serverClockOffsetMs * 0.8 + measured * 0.2;
  }

  private clearPlaceFallback(): void {
    if (this.placeFallbackTimer !== null) {
      window.clearTimeout(this.placeFallbackTimer);
      this.placeFallbackTimer = null;
    }
    this.pendingPlaceBody = null;
    this.placeInFlight = false;
  }

  private stopRelayPing(): void {
    if (this.relayPingTimer !== null) {
      window.clearInterval(this.relayPingTimer);
      this.relayPingTimer = null;
    }
  }

  private stopRelayReconnect(): void {
    if (this.relayReconnectTimer !== null) {
      window.clearTimeout(this.relayReconnectTimer);
      this.relayReconnectTimer = null;
    }
  }

  private getRelaySessionId(roomId: string): string {
    if (this.relaySessionId) return this.relaySessionId;
    try {
      const key = `mrg_relay_session:${roomId}`;
      const existing = sessionStorage.getItem(key);
      if (existing) {
        this.relaySessionId = existing;
        return existing;
      }
      const id =
        typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      sessionStorage.setItem(key, id);
      this.relaySessionId = id;
      return id;
    } catch {
      this.relaySessionId =
        this.relaySessionId ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      return this.relaySessionId;
    }
  }

  private relaySeqKey(roomId: string): string {
    return `mrg_relay_seq:${roomId}`;
  }

  private loadRelaySeq(roomId: string): number {
    try {
      const raw = sessionStorage.getItem(this.relaySeqKey(roomId));
      const value = Number(raw);
      return raw && Number.isFinite(value) && value >= 0 ? Math.floor(value) : 0;
    } catch {
      return 0;
    }
  }

  private saveRelaySeq(): void {
    if (!this.activeRoomId) return;
    try {
      sessionStorage.setItem(
        this.relaySeqKey(this.activeRoomId),
        String(this.lastRelaySeq)
      );
    } catch {
      // Ignore storage failures.
    }
  }

  private scheduleRelayReconnect(): void {
    if (!this.relayShouldReconnect || !this.activeRoomId || !this.activeRoomToken) return;
    if (this.relayReconnectTimer !== null) return;

    const backoffMs = [500, 1000, 2000, 4000, 8000][
      Math.min(this.relayReconnectAttempt, 4)
    ];
    const delay = backoffMs + Math.random() * 250;
    this.activeCallbacks?.onConnectionStatus(
      `Reconnecting in ${(delay / 1000).toFixed(1)}s...`
    );
    this.relayReconnectTimer = window.setTimeout(() => {
      this.relayReconnectTimer = null;
      this.relayReconnectAttempt += 1;
      this.connectRelayWs();
    }, delay);
  }

  private handleNetworkWakeup(): void {
    if (this.polling) {
      if (this.pollTimer !== null) {
        window.clearTimeout(this.pollTimer);
        this.pollTimer = null;
      }
      void this.pollRoomState();
    } else {
      void this.pollRoomState();
    }
    if (
      this.lastPhaseSeen === 'PLAYING' &&
      this.relayShouldReconnect &&
      !this.relayWs
    ) {
      this.scheduleRelayReconnect();
    }
  }

  private scheduleNextPoll(delayMs: number): void {
    if (!this.polling) return;
    if (this.pollTimer !== null) window.clearTimeout(this.pollTimer);
    this.pollTimer = window.setTimeout(() => {
      this.pollTimer = null;
      void this.pollRoomState();
    }, delayMs);
  }

  private fallbackToHttpPlace(body: {
    turn: number;
    xFp: number;
    yFp: number;
    variantId: string;
  }): void {
    this.clearPlaceFallback();
    void this.postRoomAction('place', body);
  }

  getSavedActiveRoom(): SavedRoomSession | null {
    try {
      const raw = sessionStorage.getItem(ACTIVE_ROOM_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as SavedRoomSession;
      return parsed?.roomToken && parsed?.wsUrl ? parsed : null;
    } catch {
      return null;
    }
  }

  private saveActiveRoom(session: SavedRoomSession): void {
    try {
      sessionStorage.setItem(ACTIVE_ROOM_KEY, JSON.stringify(session));
    } catch {
      // Ignore storage errors
    }
  }

  clearSavedActiveRoom(): void {
    try {
      sessionStorage.removeItem(ACTIVE_ROOM_KEY);
    } catch {
      // Ignore storage errors
    }
  }

  constructor(apiBase = import.meta.env.VITE_API_URL ?? 'http://localhost:3001') {
    this.apiBase = apiBase.replace(/\/$/, '');
    this.restoreSession();
  }

  private restoreSession(): void {
    if (typeof localStorage === 'undefined') return;
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as { token: string; user: AuthUserProfile };
      if (parsed.token && parsed.user?.id) {
        this.authToken = parsed.token;
        this.user = parsed.user;
        this.userId = parsed.user.id;
        this.username = parsed.user.username;
      }
    } catch {
      // Ignore corrupt session
    }
  }

  private saveSession(token: string, user: AuthUserProfile): void {
    this.authToken = token;
    this.user = user;
    this.userId = user.id;
    this.username = user.username;
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(SESSION_KEY, JSON.stringify({ token, user }));
    }
  }

  logout(): void {
    this.authToken = null;
    this.user = null;
    this.userId = null;
    this.username = null;
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(SESSION_KEY);
    }
  }

  get isAuthenticated(): boolean {
    return Boolean(this.authToken && this.user?.id);
  }

  get isGoogleAuthenticated(): boolean {
    return Boolean(this.authToken && this.user?.id);
  }

  get sessionToken(): string | null {
    return this.authToken;
  }

  async loginAsGuest(profile: {
    username: string;
    avatarUrl?: string | null;
    country: string;
  }): Promise<AuthUserProfile> {
    const res = await fetch(`${this.apiBase}/v1/auth/guest`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        username: profile.username.trim(),
        avatarUrl: profile.avatarUrl ?? null,
        country: profile.country.trim().toUpperCase(),
      }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error ?? 'Could not create player profile');
    }
    const data = await res.json();
    this.saveSession(data.token, data.user);
    return data.user;
  }

  async recoverWithCode(code: string): Promise<AuthUserProfile> {
    const res = await fetch(`${this.apiBase}/v1/auth/recover`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ code: code.trim().toUpperCase() }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(
        err.error === 'INVALID_RECOVERY_CODE'
          ? 'Format must be MRG-XXXX-XXXX'
          : err.error === 'RECOVERY_CODE_NOT_FOUND'
            ? 'No account found with that Recovery Code'
            : err.error ?? 'Could not restore account'
      );
    }
    const data = await res.json();
    this.saveSession(data.token, data.user);
    return data.user;
  }

  async loginWithGoogle(credential: string): Promise<AuthUserProfile> {
    const res = await fetch(`${this.apiBase}/v1/auth/google`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ credential }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error ?? 'Google sign-in failed');
    }
    const data = await res.json();
    this.saveSession(data.token, data.user);
    return data.user;
  }

  async updateProfileName(username: string, country?: string): Promise<AuthUserProfile> {
    if (!this.authToken) throw new Error('AUTH_REQUIRED');
    const body: { username: string; country?: string } = { username };
    if (country && /^[A-Za-z]{2}$/.test(country)) {
      body.country = country.toUpperCase();
    }
    const res = await fetch(`${this.apiBase}/v1/me`, {
      method: 'PATCH',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${this.authToken}`,
      },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error ?? 'Profile update failed');
    }
    const data = await res.json();
    this.saveSession(data.token, data.user);
    return data.user;
  }

  async updateProfileCountry(country: string): Promise<AuthUserProfile> {
    if (!this.authToken) throw new Error('AUTH_REQUIRED');
    const res = await fetch(`${this.apiBase}/v1/me`, {
      method: 'PATCH',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${this.authToken}`,
      },
      body: JSON.stringify({ country: country.trim().toUpperCase() }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error ?? 'Country update failed');
    }
    const data = await res.json();
    this.saveSession(data.token, data.user);
    return data.user;
  }

  async updateProfileAvatar(avatarUrl: string): Promise<AuthUserProfile> {
    if (!this.authToken) throw new Error('AUTH_REQUIRED');
    const res = await fetch(`${this.apiBase}/v1/me/avatar`, {
      method: 'PATCH',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${this.authToken}`,
      },
      body: JSON.stringify({ avatarUrl }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error ?? 'Avatar update failed');
    }
    const data = await res.json();
    const updatedUser: AuthUserProfile = {
      ...(this.user as AuthUserProfile),
      ...(data.user ?? {}),
      avatarUrl: data.avatarUrl ?? data.user?.avatarUrl ?? avatarUrl,
    };
    this.saveSession(this.authToken, updatedUser);
    return updatedUser;
  }

  async createCustomRoom(
    config: Partial<RoomConfig>,
    skinId?: string
  ): Promise<{
    roomId: string;
    roomCode: string;
    wsUrl: string;
    roomToken: string;
    snapshot?: RoomSnapshotPayload;
  }> {
    if (!this.isGoogleAuthenticated) throw new Error('GOOGLE_AUTH_REQUIRED');
    const res = await fetch(`${this.apiBase}/v1/rooms`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${this.authToken}`,
      },
      body: JSON.stringify(skinId ? { ...config, skinId } : config),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error ?? 'Failed to create room');
    }
    return res.json();
  }

  async joinRoomByCode(code: string, skinId?: string): Promise<{
    roomId: string;
    roomCode: string;
    wsUrl: string;
    roomToken: string;
    snapshot?: RoomSnapshotPayload;
  }> {
    if (!this.isGoogleAuthenticated) throw new Error('GOOGLE_AUTH_REQUIRED');
    const query = skinId ? `?skinId=${encodeURIComponent(skinId)}` : '';
    const res = await fetch(`${this.apiBase}/v1/rooms/${encodeURIComponent(code.trim().toUpperCase())}${query}`, {
      headers: { authorization: `Bearer ${this.authToken}` },
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error ?? 'Room not found');
    }
    return res.json();
  }

  async enqueueMatchmaking(ropeSize = 'MEDIUM', skinId?: string): Promise<any> {
    if (!this.isGoogleAuthenticated) throw new Error('GOOGLE_AUTH_REQUIRED');
    const res = await fetch(`${this.apiBase}/v1/matchmaking/enqueue`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${this.authToken}`,
      },
      body: JSON.stringify({ region: 'global', mode: 'QUICK_MATCH', ropeSize, ...(skinId ? { skinId } : {}) }),
    });
    if (!res.ok) throw new Error('Matchmaking failed');
    return res.json();
  }

  async cancelMatchmaking(): Promise<void> {
    if (!this.authToken) return;
    await fetch(`${this.apiBase}/v1/matchmaking/enqueue`, {
      method: 'DELETE',
      headers: { authorization: `Bearer ${this.authToken}` },
    }).catch(() => {});
  }

  async pollMatchmaking(): Promise<any> {
    const res = await fetch(`${this.apiBase}/v1/matchmaking/status`, {
      headers: { authorization: `Bearer ${this.authToken}` },
    });
    return res.json();
  }

  connectWebSocket(
    wsUrl: string,
    roomToken: string,
    cb: RemoteClientCallbacks,
    initialInfo?: { roomId?: string; roomCode?: string; snapshot?: RoomSnapshotPayload }
  ): void {
    this.disconnect();
    this.activeRoomToken = roomToken;
    this.activeRoomId = initialInfo?.roomId ?? this.decodeRoomIdFromToken(roomToken);
    this.activeCallbacks = cb;
    this.lastSimTurn = 0;
    this.lastRelaySeq = this.activeRoomId ? this.loadRelaySeq(this.activeRoomId) : 0;
    this.relayReconnectAttempt = 0;
    this.relaySessionId = null;
    this.lastTurnSeen = 0;
    this.lastPhaseSeen = null;
    this.lastPlayersSeen = 0;
    this.lastReadyMaskSeen = '';
    this.lastDeadlineSeen = null;
    this.lastConnectionsSeen = '';
    this.lastRejoinSeen = '';
    this.lastStartSeen = '';
    this.lastMatchSeq = -1;
    this.lastMatchOver = null;
    this.matchOverEmitted = false;
    this.consecutivePollFailures = 0;
    this.lastSnapshot = null;
    this.predictedSimTurn = null;
    this.predictedSimHash = null;
    this.lastEmoteSeenKey = '';
    this.lastEmoteSyncKey = '';
    this.hasSeededPolledEmote = false;
    this.emoteSessionStartMs = Date.now();

    if (this.activeRoomId) {
      this.saveActiveRoom({
        wsUrl,
        roomToken,
        roomId: this.activeRoomId,
        roomCode: initialInfo?.roomCode ?? initialInfo?.snapshot?.roomCode,
      });
    }

    if (initialInfo?.snapshot) {
      const snap = initialInfo.snapshot;
      this.lastMatchSeq = snap.matchSeq ?? -1;
      this.lastSnapshot = snap;
      this.lastPhaseSeen = snap.phase;
      this.lastTurnSeen = snap.currentTurn;
      this.lastPlayersSeen = snap.players.length;
      this.lastReadyMaskSeen = snap.players.map((p) => (p.ready ? '1' : '0')).join('');
      this.lastDeadlineSeen = snap.turnDeadlineMs === null ? 'paused' : String(snap.turnDeadlineMs);
      this.lastConnectionsSeen = snap.players.map((p) => (p.connected ? '1' : '0')).join('');
      this.lastRejoinSeen = this.rejoinStateKey(snap);
      this.lastStartSeen = startReadyKey(snap);
      cb.onSnapshot(snap);
    }

    const isLocalWs =
      wsUrl.startsWith('ws://localhost') ||
      wsUrl.startsWith('ws://127.0.0.1');

    if (!isLocalWs) {
      this.startHttpPolling();
      return;
    }

    this.useHttpTransport = false;
    const ws = new WebSocket(wsUrl);
    this.ws = ws;

    ws.onopen = () => {
      ws.send(JSON.stringify({ type: 'ROOM_AUTH', ts: Date.now(), payload: { roomToken } }));
    };

    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data as string) as WsEnvelope<any>;
      if (msg.type === 'ROOM_SNAPSHOT') cb.onSnapshot(msg.payload);
      else if (msg.type === 'TURN_SIMULATION') cb.onSimulation(msg.payload);
      else if (msg.type === 'TURN_START') cb.onTurnStart(msg.payload);
      else if (msg.type === 'OPPONENT_DRAG_PREVIEW') cb.onOpponentDrag(msg.payload);
      else if (msg.type === 'MATCH_OVER') cb.onMatchOver(msg.payload);
      else if (msg.type === 'ACTION_REJECTED') cb.onActionRejected(msg.payload.reason);
      else if (msg.type === 'PLAYER_CONNECTION_STATUS') {
        cb.onConnectionStatus(`Player ${msg.payload.status.toLowerCase()}`);
      }
    };

    ws.onclose = () => {
      if (this.activeRoomId && this.activeCallbacks && !this.useHttpTransport) {
        this.startHttpPolling();
      }
    };
  }

  private decodeRoomIdFromToken(token: string): string | null {
    try {
      const parts = token.split('.');
      if (parts.length < 2) return null;
      const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
      const json = JSON.parse(atob(b64));
      return typeof json.roomId === 'string' ? json.roomId : null;
    } catch {
      return null;
    }
  }

  private startHttpPolling(): void {
    if (!this.activeRoomId || !this.activeRoomToken) return;
    if (this.polling) return;
    this.useHttpTransport = true;
    this.stopRelayPing();
    this.stopRelayReconnect();
    this.relayShouldReconnect = false;
    this.relayAuthenticated = false;
    this.serverClockOffsetMs = null;
    if (this.relayWs) {
      this.relayWs.onclose = null;
      this.relayWs.close();
      this.relayWs = null;
    }
    if (this.ws) {
      this.ws.onclose = null;
      this.ws.close();
      this.ws = null;
    }
    this.onlineListener = () => this.handleNetworkWakeup();
    this.visibilityListener = () => {
      if (document.visibilityState === 'visible') this.handleNetworkWakeup();
    };
    window.addEventListener('online', this.onlineListener);
    document.addEventListener('visibilitychange', this.visibilityListener);

    // Keep the lobby on REST polling only. The authenticated relay creates
    // the Durable Object, so wait until the match is actually PLAYING before
    // opening it and locking in the region chosen by the Worker.
    this.polling = true;
    void this.pollRoomState();
  }

  private connectRelayWs(): void {
    if (!this.activeRoomId || this.relayWs) return;
    try {
      const uid = encodeURIComponent(this.userId ?? 'anon');
      const rws = new WebSocket(`${CF_RELAY_URL}/ws/${this.activeRoomId}?userId=${uid}`);
      this.relayWs = rws;
      this.relaySeq = 0;
      this.relayAuthenticated = false;
      this.relayShouldReconnect = true;
      this.lastRelayPongAt = Date.now();
      this.relaySessionId = this.getRelaySessionId(this.activeRoomId);

      rws.onopen = () => {
        // HELLO is the resume-aware successor to ROOM_AUTH. The DO still
        // accepts ROOM_AUTH from older clients. Keeping the token out of the
        // URL avoids leaking it through proxy logs.
        this.sendRelay('HELLO', {
          roomToken: this.activeRoomToken,
          userId: this.userId ?? 'anon',
          sessionId: this.relaySessionId,
          lastSeq: this.lastRelaySeq,
        });
        this.stopRelayPing();
        this.relayPingTimer = window.setInterval(() => {
          if (
            this.lastRelayPongAt > 0 &&
            Date.now() - this.lastRelayPongAt > 12000 &&
            this.relayWs?.readyState === WebSocket.OPEN
          ) {
            this.relayWs.close();
            return;
          }
          this.sendRelay('PING', { sentAt: Date.now() });
        }, 2000);
      };

      rws.onmessage = (ev) => {
        try {
          this.handleRelayMessage(JSON.parse(ev.data as string) as WsEnvelope<any>);
        } catch {
          // Ignore malformed relay frames
        }
      };

      rws.onclose = () => {
        this.stopRelayPing();
        this.relayAuthenticated = false;
        this.lastRelayPongAt = 0;
        if (this.relayWs === rws) {
          this.relayWs = null;
          if (this.pendingPlaceBody) {
            const body = this.pendingPlaceBody;
            this.fallbackToHttpPlace(body);
          }
          if (
            this.relayShouldReconnect &&
            this.lastPhaseSeen === 'PLAYING' &&
            this.activeRoomId &&
            this.activeRoomToken
          ) {
            this.scheduleRelayReconnect();
          }
        }
      };
    } catch {
      // Fallback to 204 delta polling seamlessly
    }
  }

  private handleRelayMessage(msg: WsEnvelope<any>): void {
    const serverSeq = Number(msg.seq);
    if (Number.isFinite(serverSeq) && serverSeq > this.lastRelaySeq) {
      this.lastRelaySeq = serverSeq;
      this.saveRelaySeq();
    }

    switch (msg.type) {
      case 'SYNC_STATE':
        if (msg.payload) this.applyPolledState(msg.payload);
        return;
      case 'SYNC_WAKEUP':
        void this.pollRoomState();
        return;
      case 'DRAG_PREVIEW':
        if (msg.payload?.playerId !== this.userId) {
          this.activeCallbacks?.onOpponentDrag(msg.payload);
        }
        return;
      case 'EMOTE':
        this.handleIncomingEmote(msg.payload);
        return;
      case 'MATCH_UPDATE':
        if (msg.payload?.snapshot) {
          this.clearPlaceFallback();
          this.applyPolledState({
            snapshot: msg.payload.snapshot,
            lastSimulation: msg.payload.simulation ?? null,
            matchOver: msg.payload.matchOver ?? null,
          });
        }
        return;
      case 'INPUT_ACCEPTED': {
        const input = msg.payload as PlaceInputAcceptedPayload;
        if (input?.playerId === this.userId) {
          // The DO accepted our own input: release the send lock early so the
          // next turn is never blocked by a missing MATCH_UPDATE.
          this.clearPlaceFallback();
          return;
        }
        this.maybePredictOpponentPlacement(input);
        return;
      }
      case 'INPUT_REJECTED':
        if (msg.payload?.playerId === this.userId) {
          this.clearPlaceFallback();
        }
        if (this.predictedSimTurn !== null && msg.payload?.turn === this.predictedSimTurn) {
          // The optimistic replay was wrong: drop it and re-read the board.
          this.predictedSimTurn = null;
          this.predictedSimHash = null;
          void this.pollRoomState();
        }
        return;
      case 'RESUME_DELTA': {
        const frames = Array.isArray(msg.payload?.frames) ? msg.payload.frames : [];
        for (const frame of frames) {
          this.handleRelayMessage(frame as WsEnvelope<any>);
        }
        this.activeCallbacks?.onConnectionStatus('Session resumed');
        return;
      }
      case 'RESUME_SNAPSHOT':
        if (msg.payload?.snapshot) {
          this.applyPolledState({ snapshot: msg.payload.snapshot });
        }
        this.activeCallbacks?.onConnectionStatus('Session restored');
        return;
      case 'WELCOME':
        this.relayAuthenticated = true;
        this.relayReconnectAttempt = 0;
        this.lastRelayPongAt = Date.now();
        this.stopRelayReconnect();
        this.updateServerClock(
          Number(msg.payload?.sentAt ?? msg.ts),
          Number(msg.payload?.serverNow ?? msg.ts)
        );
        this.activeCallbacks?.onConnectionStatus(
          msg.payload?.resumed ? 'Session resumed' : 'Live sync connected'
        );
        this.sendRelay('PING', { sentAt: Date.now() });
        this.maybeInitiateWebRtc();
        return;
      case 'RTC_OFFER':
        void this.handleRtcOffer(msg.payload);
        return;
      case 'RTC_ANSWER':
        void this.handleRtcAnswer(msg.payload);
        return;
      case 'RTC_ICE':
        void this.handleRtcIce(msg.payload);
        return;
      case 'PONG': {
        const sentAt = Number(msg.payload?.sentAt);
        if (Number.isFinite(sentAt)) {
          this.lastRelayRttMs = Math.max(0, Date.now() - sentAt);
          this.lastRelayPongAt = Date.now();
          this.updateServerClock(sentAt, Number(msg.payload?.serverTs ?? msg.ts));
        }
        return;
      }
      case 'ACTION_REJECTED': {
        const reason = String(msg.payload?.reason ?? 'ACTION_REJECTED');
        if (reason === 'INVALID_ROOM_TOKEN' || reason === 'INVALID_ROOM_ROLE') {
          this.relayShouldReconnect = false;
          this.stopRelayReconnect();
        }
        const retryableOverHttp =
          reason === 'AUTH_REQUIRED' ||
          reason === 'ROOM_STATE_UNAVAILABLE' ||
          reason === 'ROOM_BUSY' ||
          reason === 'LOCK_TIMEOUT';
        if (this.pendingPlaceBody && retryableOverHttp) {
          // Transport-level rejection: the input was never processed, and
          // REST is still authoritative, so retry there.
          const body = this.pendingPlaceBody;
          this.fallbackToHttpPlace(body);
          return;
        }
        // Game-logic rejection (stale turn, invalid placement, spent variant):
        // drop the pending attempt instead of blindly re-submitting it.
        this.clearPlaceFallback();
        this.activeCallbacks?.onActionRejected(reason);
        return;
      }
      default:
        return;
    }
  }

  private ensurePredictionWorker(): Worker | null {
    if (this.predictionWorker) return this.predictionWorker;
    if (typeof Worker === 'undefined') return null;
    try {
      const worker = new Worker(new URL('../workers/physicsWorker.ts', import.meta.url), {
        type: 'module',
      });
      worker.onmessage = (event: MessageEvent<PhysicsWorkerResponse>) => {
        const data = event.data;
        if (data.kind !== 'PREDICT') return;
        const pending = this.pendingPrediction;
        if (!pending || data.id !== pending.id) return;
        this.pendingPrediction = null;
        if (!data.simulation) return;
        // The authoritative simulation may have landed first.
        if (this.lastSimTurn >= pending.turn) return;
        this.predictedSimTurn = pending.turn;
        this.predictedSimHash = data.simulation.finalStateHash ?? null;
        this.activeCallbacks?.onSimulation(data.simulation);
      };
      this.predictionWorker = worker;
      return worker;
    } catch {
      return null;
    }
  }

  /**
   * Optimistic opponent replay: INPUT_ACCEPTED arrives before the authoritative
   * simulation, so run the same deterministic physics in the worker and animate
   * immediately. The authoritative MATCH_UPDATE frame is deduped by hash.
   * Without a worker we skip the replay; the authoritative update still animates.
   */
  private maybePredictOpponentPlacement(input: PlaceInputAcceptedPayload): void {
    if (!input || input.playerId === this.userId) return;
    const snap = this.lastSnapshot;
    if (!snap || snap.phase !== 'PLAYING') return;
    if (input.turn !== snap.currentTurn) return;
    if (!input.preStateHash || this.predictedSimTurn === input.turn) return;
    if (this.pendingPrediction?.turn === input.turn) return;
    if (computeSyncStateHash(snap.worldState) !== input.preStateHash) return;
    const playerIdx = snap.players.findIndex((p) => p.id === input.playerId);
    if (playerIdx < 0) return;

    const worker = this.ensurePredictionWorker();
    if (!worker) return;

    const playerCounts: Record<string, number> = {};
    for (const p of snap.players) playerCounts[p.id] = p.remainingMagnets;

    const id = ++this.predictionSeq;
    this.pendingPrediction = { id, turn: input.turn };
    const request: PhysicsWorkerRequest = {
      kind: 'PREDICT',
      id,
      world: structuredClone(snap.worldState),
      playerId: input.playerId,
      xFp: input.xFp,
      yFp: input.yFp,
      variantId: input.variantId ?? 'STANDARD',
      turn: input.turn,
      playerCounts,
    };
    try {
      worker.postMessage(request);
    } catch {
      this.pendingPrediction = null;
    }
  }

  private sendRelay(type: string, payload: unknown): void {
    if (this.relayWs && this.relayWs.readyState === WebSocket.OPEN) {
      this.relaySeq += 1;
      this.relayWs.send(
        JSON.stringify({ type, ts: Date.now(), seq: this.relaySeq, payload })
      );
    }
  }

  private async pollRoomState(): Promise<void> {
    if (!this.activeRoomId || !this.activeRoomToken || !this.activeCallbacks || this.pollInFlight) return;
    this.pollInFlight = true;
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 9000);
    const params = new URLSearchParams();
    if (this.lastPhaseSeen) params.set('sincePhase', this.lastPhaseSeen);
    if (this.lastTurnSeen > 0) params.set('sinceTurn', String(this.lastTurnSeen));
    if (this.lastPlayersSeen > 0) params.set('sincePlayers', String(this.lastPlayersSeen));
    if (this.lastReadyMaskSeen) params.set('sinceReady', this.lastReadyMaskSeen);
    if (this.lastDeadlineSeen) params.set('sinceDeadline', this.lastDeadlineSeen);
    if (this.lastConnectionsSeen) params.set('sinceConnections', this.lastConnectionsSeen);
    if (this.lastRejoinSeen) params.set('sinceRejoin', this.lastRejoinSeen);
    if (this.lastStartSeen) params.set('sinceStart', this.lastStartSeen);
    // Always send sinceEmote (even when empty "") so the server detects the
    // very first emote sent after a match starts, ends, or forfeits.
    params.set('sinceEmote', this.lastEmoteSyncKey);

    const requestStartedAt = Date.now();
    try {
      const res = await fetch(
        `${this.apiBase}/v1/rooms/id/${this.activeRoomId}/state?${params.toString()}`,
        {
          cache: 'no-store',
          headers: { 'x-room-token': this.activeRoomToken },
          signal: controller.signal,
        }
      );
      if (res.status === 204) {
        if (this.consecutivePollFailures >= 5) {
          this.activeCallbacks.onConnectionStatus('Reconnected!');
        }
        this.consecutivePollFailures = 0;
        return;
      }
      if (res.status === 404 || res.status === 401) {
        this.clearSavedActiveRoom();
        this.activeCallbacks.onConnectionStatus('Room session ended');
        this.polling = false;
        if (this.pollTimer !== null) {
          window.clearTimeout(this.pollTimer);
          this.pollTimer = null;
        }
        return;
      }
      if (!res.ok) {
        throw new Error(`HTTP_${res.status}`);
      }
      const data = (await res.json()) as {
        snapshot: RoomSnapshotPayload;
        lastSimulation?: TurnSimulationPayload | null;
        dragPreview?: { playerId: string; xFp: number; yFp: number; active: boolean; isValid: boolean } | null;
        lastEmote?: { id?: string; playerId: string; emoteId: string; ts?: number } | null;
        matchOver?: MatchOverPayload | null;
        serverNow?: number;
      };
      if (Number.isFinite(data.serverNow)) {
        this.updateServerClock(requestStartedAt, Number(data.serverNow));
      }
      if (this.consecutivePollFailures >= 5) {
        this.activeCallbacks.onConnectionStatus('Reconnected!');
      }
      this.consecutivePollFailures = 0;
      this.applyPolledState(data);
    } catch {
      this.consecutivePollFailures += 1;
      if (this.consecutivePollFailures === 5) {
        this.activeCallbacks?.onConnectionStatus('Reconnecting to match...');
      }
    } finally {
      window.clearTimeout(timeoutId);
      this.pollInFlight = false;
      if (this.polling) {
        this.scheduleNextPoll(
          nextPollDelayMs({
            hidden:
              typeof document !== 'undefined' && document.visibilityState === 'hidden',
            failures: this.consecutivePollFailures,
            phase: this.lastSnapshot?.phase ?? null,
            isMyTurn: this.lastSnapshot?.activePlayerId === this.userId,
          })
        );
      }
    }
  }

  private parseIncomingEmote(raw: unknown): {
    key: string;
    id?: string;
    playerId: string;
    emoteId: string;
    ts?: number;
  } | null {
    return parseEmoteFrame(raw);
  }

  /**
   * Keep /state polling aligned with the REST emote key. The first response
   * seeds old emotes silently so reload/reconnect never replays them; emotes
   * created after this session started remain visible even in the first poll.
   */
  private syncPolledEmote(raw: unknown): void {
    const emote = this.parseIncomingEmote(raw);
    const restKey = emote?.key ?? '';
    this.lastEmoteSyncKey = restKey;
    if (this.hasSeededPolledEmote) return;
    this.hasSeededPolledEmote = true;
    if (!emote) return;
    const sentBeforeThisSession =
      typeof emote.ts !== 'number' || emote.ts < this.emoteSessionStartMs - 1000;
    if (sentBeforeThisSession) this.lastEmoteSeenKey = restKey;
  }

  private handleIncomingEmote(raw: unknown): void {
    const emote = this.parseIncomingEmote(raw);
    if (!emote) return;
    if (
      isEmoteStale(emote, this.getServerNowMs(), this.serverClockOffsetMs !== null)
    ) {
      // Consume stale keys so polling does not repeatedly return the same payload.
      this.lastEmoteSeenKey = emote.key;
      this.lastEmoteSyncKey = emote.key;
      return;
    }
    if (emote.key === this.lastEmoteSeenKey) return;
    this.lastEmoteSeenKey = emote.key;
    this.lastEmoteSyncKey = emote.key;
    if (emote.playerId === this.userId) return;
    this.activeCallbacks?.onEmote?.({
      id: emote.id,
      playerId: emote.playerId,
      emoteId: emote.emoteId,
      ts: emote.ts,
    });
  }

  private applyPolledState(data: {
    snapshot?: RoomSnapshotPayload;
    lastSimulation?: TurnSimulationPayload | null;
    dragPreview?: { playerId: string; xFp: number; yFp: number; active: boolean; isValid: boolean } | null;
    lastEmote?: { id?: string; playerId: string; emoteId: string; ts?: number } | null;
    matchOver?: MatchOverPayload | null;
  }): void {
    const cb = this.activeCallbacks;
    if (!cb || !data.snapshot) return;

    const snap = data.snapshot;
    const order = checkSnapshotOrder(
      {
        lastMatchSeq: this.lastMatchSeq,
        lastTurnSeen: this.lastTurnSeen,
        lastPhaseSeen: this.lastPhaseSeen,
      },
      snap
    );
    if (!order.accept) return;
    this.lastMatchSeq = order.next.lastMatchSeq;
    this.lastSnapshot = snap;

    if (data.lastSimulation && data.lastSimulation.turn > this.lastSimTurn) {
      const sim = data.lastSimulation;
      this.lastSimTurn = sim.turn;
      const matchesPrediction =
        this.predictedSimTurn === sim.turn &&
        this.predictedSimHash !== null &&
        sim.finalStateHash !== undefined &&
        this.predictedSimHash === sim.finalStateHash;
      // Already animated optimistically and the board agrees: just reconcile.
      if (!matchesPrediction) cb.onSimulation(sim);
      this.predictedSimTurn = null;
      this.predictedSimHash = null;
    }

    if (
      snap.phase === 'PLAYING' &&
      snap.activePlayerId &&
      (this.lastPhaseSeen !== 'PLAYING' || snap.currentTurn !== this.lastTurnSeen)
    ) {
      cb.onTurnStart({
        turn: snap.currentTurn,
        activePlayerId: snap.activePlayerId,
        turnDeadlineMs: snap.turnDeadlineMs,
      });
    }

    this.lastPhaseSeen = snap.phase;
    this.lastTurnSeen = snap.currentTurn;
    this.lastPlayersSeen = snap.players.length;
    this.lastReadyMaskSeen = snap.players.map((p) => (p.ready ? '1' : '0')).join('');
    this.lastDeadlineSeen = snap.turnDeadlineMs === null ? 'paused' : String(snap.turnDeadlineMs);
    this.lastConnectionsSeen = snap.players.map((p) => (p.connected ? '1' : '0')).join('');
    this.lastRejoinSeen = this.rejoinStateKey(snap);
    this.lastStartSeen = startReadyKey(snap);
    cb.onSnapshot(snap);

    if (data.dragPreview && data.dragPreview.playerId !== this.userId) {
      cb.onOpponentDrag(data.dragPreview);
    }

    this.syncPolledEmote(data.lastEmote);
    if (data.lastEmote) {
      this.handleIncomingEmote(data.lastEmote);
    }
    if (data.matchOver) this.lastMatchOver = data.matchOver;

    // A relay RESUME_SNAPSHOT can omit matchOver while REST state still has it.
    // Keep the last authoritative result so a finished room always terminates.
    const terminalResult =
      data.matchOver ?? (snap.phase === 'FINISHED' ? this.lastMatchOver : null);
    if (terminalResult && !this.matchOverEmitted) {
      this.matchOverEmitted = true;
      cb.onMatchOver(terminalResult);
    } else if (snap.phase === 'PLAYING') {
      this.matchOverEmitted = false;
      this.lastMatchOver = null;
    }

    if (snap.phase === 'FINISHED') {
      this.relayShouldReconnect = false;
      this.stopRelayReconnect();
      return;
    }

    if (
      snap.phase === 'PLAYING' &&
      this.useHttpTransport &&
      !this.relayWs &&
      this.relayReconnectTimer === null &&
      this.activeRoomId &&
      this.activeRoomToken
    ) {
      this.connectRelayWs();
    }
  }

  private async postRoomAction(path: string, body: unknown): Promise<RoomActionResponse | null> {
    if (!this.activeRoomId || !this.activeRoomToken) return null;
    const isSilent = path === 'drag';
    const maxAttempts = isSilent ? 1 : 3;
    const delays = [0, 150, 400];

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      if (attempt > 0) {
        await new Promise((r) => setTimeout(r, delays[attempt] ?? 400));
      }
      if (!this.activeRoomId || !this.activeRoomToken) return null;
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 6000);
      try {
        const res = await fetch(`${this.apiBase}/v1/rooms/id/${this.activeRoomId}/${path}`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-room-token': this.activeRoomToken,
          },
          body: JSON.stringify(body),
          signal: controller.signal,
        });
        const data = (await res.json().catch(() => ({}))) as RoomActionResponse;
        if (res.status === 503 || res.status >= 500) {
          if (attempt < maxAttempts - 1) continue;
        }
        if (!res.ok) {
          if (res.status === 409) {
            void this.pollRoomState();
            return null;
          }
          if (!isSilent) {
            this.activeCallbacks?.onActionRejected(data.error ?? 'ACTION_FAILED');
          }
          return null;
        }
        if (data.simulation) {
          const statePayload = {
            snapshot: data.snapshot,
            lastSimulation: data.simulation,
            matchOver: data.matchOver ?? null,
          };
          this.applyPolledState(statePayload);
          this.sendRelay('SYNC_STATE', statePayload);
        } else if (data.snapshot) {
          const statePayload = {
            snapshot: data.snapshot,
            matchOver: data.matchOver ?? null,
          };
          this.applyPolledState(statePayload);
          this.sendRelay('SYNC_STATE', statePayload);
        }
        return data;
      } catch {
        if (attempt >= maxAttempts - 1 && !isSilent) {
          this.activeCallbacks?.onConnectionStatus('Network unstable — retrying sync...');
          void this.pollRoomState();
        }
      } finally {
        window.clearTimeout(timeoutId);
      }
    }
    return null;
  }

  sendStartMatch(): void {
    if (this.useHttpTransport || !this.ws || this.ws.readyState !== WebSocket.OPEN) {
      void this.postRoomAction('start', {});
      return;
    }
    this.send('LOBBY_START_MATCH', {});
  }

  sendReady(ready: boolean): void {
    if (this.useHttpTransport || !this.ws || this.ws.readyState !== WebSocket.OPEN) {
      void this.postRoomAction('ready', { ready });
      return;
    }
    this.send('LOBBY_READY', { ready });
  }

  /** Authoritative READY for the pre-match intro. Always uses REST so a relay
   * reconnect cannot lose the tap. */
  async sendMatchReady(ready: boolean, startRoundId?: string | null): Promise<void> {
    await this.postRoomAction('match-ready', {
      ready,
      startRoundId: startRoundId ?? undefined,
    });
  }

  sendUpdateConfig(patch: Partial<RoomConfig>): void {
    if (this.useHttpTransport || !this.ws || this.ws.readyState !== WebSocket.OPEN) {
      void this.postRoomAction('config', patch);
      return;
    }
    this.send('LOBBY_UPDATE_CONFIG', patch);
  }

  sendEmote(emoteId: string): void {
    // Emotes go through the authoritative relay/REST path only. The old
    // WebRTC fast-path had no delivery fallback, so a half-dead data channel
    // silently swallowed emotes.
    if (
      this.relayWs &&
      this.relayWs.readyState === WebSocket.OPEN &&
      this.relayAuthenticated
    ) {
      this.sendRelay('SEND_EMOTE', { emoteId });
      return;
    }
    if (this.useHttpTransport || !this.ws || this.ws.readyState !== WebSocket.OPEN) {
      void this.postRoomAction('emote', { emoteId });
      return;
    }
    this.send('SEND_EMOTE', { emoteId });
  }

  async fetchDailyPuzzle(): Promise<any> {
    const res = await fetch(`${this.apiBase}/v1/puzzles/daily`);
    if (!res.ok) throw new Error('Failed to load daily puzzle');
    return res.json();
  }

  sendDragPreview(turn: number, xFp: number, yFp: number, active: boolean): void {
    const now = Date.now();
    if (now - this.lastDragSent < 70) return;
    this.lastDragSent = now;
    const quantX = Math.round(xFp / 256) * 256;
    const quantY = Math.round(yFp / 256) * 256;
    if (this.sendWebRtc('DRAG_PREVIEW', {
      playerId: this.userId,
      turn,
      xFp: quantX,
      yFp: quantY,
      active,
    })) {
      return;
    }
    if (this.relayWs && this.relayWs.readyState === WebSocket.OPEN) {
      // The DO binds identity from the room token, so identity/proof fields
      // are redundant. Quantising drag coords also shortens every frame.
      this.sendRelay('DRAG_PREVIEW', {
        turn,
        xFp: quantX,
        yFp: quantY,
        active,
      });
      return;
    }
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.send('DRAG_PREVIEW', { turn, xFp, yFp, active });
    }
  }

  sendPlaceMagnet(
    turn: number,
    xFp: number,
    yFp: number,
    preStateHash?: string,
    variantId: MagnetVariantId = 'STANDARD'
  ): void {
    // Short debounce only: a slow server must not swallow the next attempt.
    if (this.placeInFlight && Date.now() - this.placeSentAtMs < 500) return;
    this.placeSentAtMs = Date.now();
    const body = {
      turn,
      xFp,
      yFp,
      variantId,
      ...(preStateHash ? { preStateHash } : {}),
    };

    // Phase 2: the authenticated Durable Object is the primary input path.
    // If P2P DataChannel is open, also push INPUT_ACCEPTED directly (~15-40ms)
    // while DO validates & persists in the background.
    if (preStateHash && this.userId) {
      this.sendWebRtc('INPUT_ACCEPTED', {
        turn,
        playerId: this.userId,
        xFp,
        yFp,
        variantId,
        preStateHash,
        serverTs: Date.now(),
      });
    }
    if (this.relayWs && this.relayWs.readyState === WebSocket.OPEN && this.relayAuthenticated) {
      this.placeInFlight = true;
      this.pendingPlaceBody = body;
      this.sendRelay('PLACE_MAGNET', body);
      this.placeFallbackTimer = window.setTimeout(() => {
        if (this.pendingPlaceBody) {
          const pending = this.pendingPlaceBody;
          this.fallbackToHttpPlace(pending);
        }
      }, 1500);
      return;
    }

    if (this.useHttpTransport || !this.ws || this.ws.readyState !== WebSocket.OPEN) {
      this.placeInFlight = true;
      void this.postRoomAction('place', body).finally(() => {
        this.placeInFlight = false;
      });
      return;
    }
    this.send('PLACE_MAGNET', body);
  }

  sendRematch(): void {
    if (this.useHttpTransport || !this.ws || this.ws.readyState !== WebSocket.OPEN) {
      void this.postRoomAction('rematch', {});
      return;
    }
    this.send('REQUEST_REMATCH', {});
  }

  /** Temporary exit. Keeps the saved room so a reload can rejoin mid-match. */
  exitToHub(): void {
    this.disconnect(true);
  }

  /** Leaving a lobby removes the player from that lobby. */
  async leaveLobby(): Promise<boolean> {
    const data = await this.postRoomAction('leave', {});
    if (!data) return false;
    this.disconnect(false);
    return true;
  }

  /**
   * Explicit leave during a match: forfeit and finish the room.
   * Returns the authoritative result from the server. The returned snapshot
   * has already been applied through applyPolledState, so the UI commits only
   * after the server confirms the finish.
   */
  async leaveMatch(): Promise<MatchOverPayload | null> {
    const data = await this.postRoomAction('leave', { forfeit: true });
    const result = data?.matchOver ?? null;
    // If the request failed, keep the room session alive so RETRY FORFEIT can
    // reach the same authoritative endpoint. A successful result is terminal.
    if (result) this.disconnect(false);
    else void this.pollRoomState();
    return result;
  }

  disconnect(preserveSavedRoom = false): void {
    this.clearPlaceFallback();
    this.pendingPrediction = null;
    if (this.predictionWorker) {
      this.predictionWorker.terminate();
      this.predictionWorker = null;
    }
    this.stopRelayPing();
    this.stopRelayReconnect();
    this.relayShouldReconnect = false;
    this.relayAuthenticated = false;
    this.relaySessionId = null;
    this.serverClockOffsetMs = null;
    if (this.pollTimer !== null) {
      window.clearTimeout(this.pollTimer);
      this.pollTimer = null;
    }
    if (this.onlineListener) {
      window.removeEventListener('online', this.onlineListener);
      this.onlineListener = null;
    }
    if (this.visibilityListener) {
      document.removeEventListener('visibilitychange', this.visibilityListener);
      this.visibilityListener = null;
    }
    if (!preserveSavedRoom) {
      this.clearSavedActiveRoom();
    }
    this.polling = false;
    this.useHttpTransport = false;
    this.lastSnapshot = null;
    this.lastMatchSeq = -1;
    this.predictedSimTurn = null;
    this.predictedSimHash = null;
    this.activeRoomId = null;
    this.activeRoomToken = null;
    this.activeCallbacks = null;
    this.consecutivePollFailures = 0;
    this.closeWebRtc();
    if (this.relayWs) {
      this.relayWs.onclose = null;
      this.relayWs.close();
      this.relayWs = null;
    }
    if (this.ws) {
      this.ws.onclose = null;
      this.ws.close();
      this.ws = null;
    }
  }

  private send(type: string, payload: unknown): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type, ts: Date.now(), payload }));
    }
  }

  private sendWebRtc(type: string, payload: unknown): boolean {
    if (!this.rtcChannel || this.rtcChannel.readyState !== 'open') return false;
    try {
      this.rtcChannel.send(JSON.stringify({ type, ts: Date.now(), payload }));
      return true;
    } catch {
      return false;
    }
  }

  private bindRtcChannel(ch: RTCDataChannel): void {
    this.rtcChannel = ch;
    ch.onopen = () => {
      if (this.rtcFallbackTimer !== null) {
        window.clearTimeout(this.rtcFallbackTimer);
        this.rtcFallbackTimer = null;
      }
      this.activeCallbacks?.onConnectionStatus('P2P Fast Sync');
    };
    ch.onmessage = (ev) => {
      try {
        const msg = JSON.parse(String(ev.data)) as WsEnvelope<any>;
        if (msg.type === 'DRAG_PREVIEW' && msg.payload?.playerId !== this.userId) {
          this.activeCallbacks?.onOpponentDrag(msg.payload);
        } else if (msg.type === 'EMOTE') {
          this.handleIncomingEmote(msg.payload);
        } else if (msg.type === 'INPUT_ACCEPTED') {
          this.maybePredictOpponentPlacement(msg.payload as PlaceInputAcceptedPayload);
        }
      } catch {
        // Ignore malformed P2P frames.
      }
    };
    ch.onclose = () => {
      if (this.rtcChannel === ch) this.rtcChannel = null;
    };
  }

  private createRtcPeer(): RTCPeerConnection | null {
    if (typeof RTCPeerConnection === 'undefined') return null;
    const pc = new RTCPeerConnection({
      iceServers: [
        { urls: 'stun:stun.cloudflare.com:3478' },
        { urls: 'stun:stun.l.google.com:19302' },
      ],
    });
    pc.onicecandidate = (ev) => {
      if (ev.candidate && this.relayWs?.readyState === WebSocket.OPEN) {
        this.sendRelay('RTC_ICE', { candidate: ev.candidate.toJSON() });
      }
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
        this.closeWebRtc();
      }
    };
    return pc;
  }

  private maybeInitiateWebRtc(): void {
    if (!this.activeRoomId || this.rtcPc || this.rtcOfferedRoomId === this.activeRoomId) return;
    const snap = this.lastSnapshot;
    if (!snap || snap.players.length !== 2) return;
    const me = snap.players.find((p) => p.id === this.userId);
    if (!me?.isHost) return;

    const pc = this.createRtcPeer();
    if (!pc) return;
    this.rtcPc = pc;
    this.rtcOfferedRoomId = this.activeRoomId;
    const ch = pc.createDataChannel('mrg-fast', { ordered: true });
    this.bindRtcChannel(ch);

    this.rtcFallbackTimer = window.setTimeout(() => {
      if (this.rtcChannel?.readyState !== 'open') {
        this.closeWebRtc();
      }
    }, 3500);

    void pc
      .createOffer()
      .then((offer) => pc.setLocalDescription(offer).then(() => offer))
      .then((offer) => {
        if (this.relayWs?.readyState === WebSocket.OPEN) {
          this.sendRelay('RTC_OFFER', { sdp: offer.sdp, type: offer.type });
        }
      })
      .catch(() => {
        this.closeWebRtc();
      });
  }

  private async handleRtcOffer(payload: any): Promise<void> {
    if (this.lastSnapshot?.players.length !== 2) return;
    const sdp = payload?.signal?.sdp;
    const type = payload?.signal?.type;
    if (typeof sdp !== 'string' || typeof type !== 'string') return;
    this.closeWebRtc();
    const pc = this.createRtcPeer();
    if (!pc) return;
    this.rtcPc = pc;
    pc.ondatachannel = (ev) => {
      this.bindRtcChannel(ev.channel);
    };
    try {
      await pc.setRemoteDescription({ type: type as RTCSdpType, sdp });
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      if (this.relayWs?.readyState === WebSocket.OPEN) {
        this.sendRelay('RTC_ANSWER', { sdp: answer.sdp, type: answer.type });
      }
    } catch {
      this.closeWebRtc();
    }
  }

  private async handleRtcAnswer(payload: any): Promise<void> {
    const pc = this.rtcPc;
    const sdp = payload?.signal?.sdp;
    const type = payload?.signal?.type;
    if (!pc || typeof sdp !== 'string' || typeof type !== 'string') return;
    try {
      await pc.setRemoteDescription({ type: type as RTCSdpType, sdp });
    } catch {
      this.closeWebRtc();
    }
  }

  private async handleRtcIce(payload: any): Promise<void> {
    const pc = this.rtcPc;
    const candidate = payload?.signal?.candidate;
    if (!pc || !candidate) return;
    try {
      await pc.addIceCandidate(new RTCIceCandidate(candidate));
    } catch {
      // Ignore late/invalid ICE candidates.
    }
  }

  private closeWebRtc(): void {
    this.rtcOfferedRoomId = null;
    if (this.rtcFallbackTimer !== null) {
      window.clearTimeout(this.rtcFallbackTimer);
      this.rtcFallbackTimer = null;
    }
    if (this.rtcChannel) {
      this.rtcChannel.onopen = null;
      this.rtcChannel.onmessage = null;
      this.rtcChannel.onclose = null;
      try {
        this.rtcChannel.close();
      } catch {
        // Ignore.
      }
      this.rtcChannel = null;
    }
    if (this.rtcPc) {
      this.rtcPc.onicecandidate = null;
      this.rtcPc.ondatachannel = null;
      this.rtcPc.onconnectionstatechange = null;
      try {
        this.rtcPc.close();
      } catch {
        // Ignore.
      }
      this.rtcPc = null;
    }
  }
}
