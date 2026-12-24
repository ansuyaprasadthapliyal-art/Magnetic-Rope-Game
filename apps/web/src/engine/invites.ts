import { getDefaultApiBase } from './apiConfig';

export interface IncomingRoomInvite {
  id: string;
  fromUserId: string;
  fromUsername: string;
  fromAvatarUrl: string | null;
  fromLevel: number;
  roomCode: string;
  createdAt: number;
  expiresAt: number;
}

export async function sendRoomInvite(
  authToken: string,
  targetUserId: string,
  roomCode: string
): Promise<boolean> {
  try {
    const res = await fetch(`${getDefaultApiBase()}/v1/invites`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({ targetUserId, roomCode }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function fetchPendingInvites(authToken: string): Promise<IncomingRoomInvite[]> {
  try {
    const res = await fetch(`${getDefaultApiBase()}/v1/invites`, {
      headers: { authorization: `Bearer ${authToken}` },
      cache: 'no-store',
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { invites?: IncomingRoomInvite[] };
    return Array.isArray(data.invites) ? data.invites : [];
  } catch {
    return [];
  }
}

export async function respondToInvite(
  authToken: string,
  inviteId: string,
  action: 'ACCEPT' | 'DECLINE'
): Promise<{ ok: boolean; roomCode: string | null }> {
  try {
    const res = await fetch(`${getDefaultApiBase()}/v1/invites/${encodeURIComponent(inviteId)}/respond`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({ action }),
    });
    if (!res.ok) return { ok: false, roomCode: null };
    const data = (await res.json()) as { ok?: boolean; roomCode?: string | null };
    return { ok: Boolean(data.ok), roomCode: data.roomCode ?? null };
  } catch {
    return { ok: false, roomCode: null };
  }
}
