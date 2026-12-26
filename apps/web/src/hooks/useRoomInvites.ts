import { useCallback, useEffect, useState, type MutableRefObject } from 'react';
import type { RopeSize, SurfaceTheme } from '@mrg/physics';
import type { RoomSnapshotPayload } from '@mrg/shared';
import {
  fetchPendingInvites,
  respondToInvite,
  sendRoomInvite,
  type IncomingRoomInvite,
} from '../engine/invites';
import type { MagnetSkinId } from '../engine/magnetSkins';
import type { AuthUserProfile, RemoteMatchClient } from '../engine/RemoteMatchClient';

export interface UseRoomInvitesOptions {
  remoteClientRef: MutableRefObject<RemoteMatchClient | null>;
  inMatchMode: 'NONE' | 'OFFLINE' | 'ONLINE';
  activeTab: string;
  authUser: AuthUserProfile | null;
  ropeSize: RopeSize;
  surface: SurfaceTheme;
  magnetsPerPlayer: number;
  turnTimerSec: number;
  equippedSkin: MagnetSkinId;
  requireGoogleForOnline: (feature: string) => boolean;
  connectToOnlineRoom: (
    wsUrl: string,
    roomToken: string,
    roomCode?: string,
    initial?: { roomId?: string; snapshot?: RoomSnapshotPayload }
  ) => void;
  setHubStatus: (status: string | null) => void;
  onRoomCreated: () => void;
  onInviteSent: () => void;
  onJoinByCode: (code: string) => void;
}

export interface UseRoomInvitesResult {
  pendingInvites: IncomingRoomInvite[];
  handleInvitePlayer: (targetUserId: string, targetUsername: string) => Promise<boolean>;
  handleAcceptInvite: (invite: IncomingRoomInvite) => Promise<void>;
  handleDeclineInvite: (invite: IncomingRoomInvite) => Promise<void>;
}

export function useRoomInvites({
  remoteClientRef,
  inMatchMode,
  activeTab,
  authUser,
  ropeSize,
  surface,
  magnetsPerPlayer,
  turnTimerSec,
  equippedSkin,
  requireGoogleForOnline,
  connectToOnlineRoom,
  setHubStatus,
  onJoinByCode,
  onRoomCreated,
  onInviteSent,
}: UseRoomInvitesOptions): UseRoomInvitesResult {
  const [pendingInvites, setPendingInvites] = useState<IncomingRoomInvite[]>([]);

  // Poll incoming direct room invites every 60s ONLY while signed in on Home (paused when hidden or on other tabs).
  // Cuts idle Worker requests by ~85-95% to preserve the free 100k/day quota.
  useEffect(() => {
    const client = remoteClientRef.current;
    if (
      inMatchMode !== 'NONE' ||
      activeTab !== 'PLAY' ||
      !authUser ||
      authUser.provider !== 'GOOGLE' ||
      !client?.sessionToken
    ) {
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
    const timer = window.setInterval(() => void pull(), 60_000);
    const onVis = () => {
      if (!document.hidden) void pull();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [remoteClientRef, inMatchMode, activeTab, authUser]);

  const handleInvitePlayer = useCallback(
    async (targetUserId: string, targetUsername: string) => {
      if (!requireGoogleForOnline('Direct Player Invites')) return false;
      const client = remoteClientRef.current;
      const token = client?.sessionToken;
      if (!client || !token) return false;
      setHubStatus(`Inviting ${targetUsername}...`);
      try {
        const room = await client.createCustomRoom(
          { ropeSize, surface, magnetsPerPlayer, turnTimerSec },
          equippedSkin
        );
        onRoomCreated();
        const sent = await sendRoomInvite(token, targetUserId, room.roomCode);
        if (sent) onInviteSent();
        connectToOnlineRoom(room.wsUrl, room.roomToken, room.roomCode, {
          roomId: room.roomId,
          snapshot: room.snapshot,
        });
        setHubStatus(
          sent
            ? `Invite sent to ${targetUsername}! Waiting in room ${room.roomCode}...`
            : `Room ${room.roomCode} ready — share the code with ${targetUsername}.`
        );
        return sent;
      } catch (err: any) {
        setHubStatus(err?.message ?? 'Could not send invite');
        return false;
      }
    },
    [
      remoteClientRef,
      requireGoogleForOnline,
      setHubStatus,
      ropeSize,
      surface,
      magnetsPerPlayer,
      turnTimerSec,
      equippedSkin,
      connectToOnlineRoom,
      onRoomCreated,
      onInviteSent,
    ]
  );

  const handleAcceptInvite = useCallback(
    async (invite: IncomingRoomInvite) => {
      const token = remoteClientRef.current?.sessionToken;
      setPendingInvites((prev) => prev.filter((i) => i.id !== invite.id));
      if (token) {
        const res = await respondToInvite(token, invite.id, 'ACCEPT');
        const code = res.roomCode ?? invite.roomCode;
        onJoinByCode(code);
        return;
      }
      onJoinByCode(invite.roomCode);
    },
    [remoteClientRef, onJoinByCode]
  );

  const handleDeclineInvite = useCallback(
    async (invite: IncomingRoomInvite) => {
      const token = remoteClientRef.current?.sessionToken;
      setPendingInvites((prev) => prev.filter((i) => i.id !== invite.id));
      if (token) {
        void respondToInvite(token, invite.id, 'DECLINE');
      }
    },
    [remoteClientRef]
  );

  return {
    pendingInvites,
    handleInvitePlayer,
    handleAcceptInvite,
    handleDeclineInvite,
  };
}
