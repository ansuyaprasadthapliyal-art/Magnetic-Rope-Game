import { getDefaultApiBase } from './apiConfig';

export const MAX_FRIENDS = 40;

export type FriendshipStatus = 'NONE' | 'PENDING_IN' | 'PENDING_OUT' | 'ACCEPTED' | 'BLOCKED';

export interface PlayerSummary {
  id: string;
  playerUid: string | null;
  username: string;
  country?: string | null;
  avatarUrl: string | null;
  level: number;
  xp: number;
  mmr: number;
  wins: number;
  losses: number;
  friendshipStatus?: FriendshipStatus;
}

export interface FriendsOverview {
  friends: PlayerSummary[];
  incoming: PlayerSummary[];
  outgoing: PlayerSummary[];
  count: number;
  maxFriends: number;
  offline?: boolean;
}

function authHeaders(token: string | null | undefined): Record<string, string> {
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export async function searchPlayers(
  query: string,
  token?: string | null,
  signal?: AbortSignal
): Promise<PlayerSummary[]> {
  const res = await fetch(
    `${getDefaultApiBase()}/v1/players/search?q=${encodeURIComponent(query)}&limit=10`,
    { headers: authHeaders(token), signal }
  );
  if (!res.ok) throw new Error(`HTTP_${res.status}`);
  const data = (await res.json()) as { players?: Array<Partial<PlayerSummary> & { id: string; username: string }> };
  if (!Array.isArray(data.players)) return [];
  return data.players.map((p) => ({
    id: p.id,
    playerUid: p.playerUid ?? null,
    username: p.username,
    country: p.country ?? null,
    avatarUrl: p.avatarUrl ?? null,
    level: typeof p.level === 'number' && p.level >= 1 ? Math.floor(p.level) : 1,
    xp: typeof p.xp === 'number' && p.xp >= 0 ? Math.floor(p.xp) : 0,
    mmr: typeof p.mmr === 'number' ? p.mmr : 1000,
    wins: typeof p.wins === 'number' ? p.wins : 0,
    losses: typeof p.losses === 'number' ? p.losses : 0,
    friendshipStatus: p.friendshipStatus ?? 'NONE',
  }));
}

export async function fetchFriends(token: string): Promise<FriendsOverview> {
  const res = await fetch(`${getDefaultApiBase()}/v1/friends`, {
    headers: authHeaders(token),
  });
  if (!res.ok) throw new Error(`HTTP_${res.status}`);
  const data = (await res.json()) as Partial<FriendsOverview>;
  return {
    friends: Array.isArray(data.friends) ? data.friends : [],
    incoming: Array.isArray(data.incoming) ? data.incoming : [],
    outgoing: Array.isArray(data.outgoing) ? data.outgoing : [],
    count: typeof data.count === 'number' ? data.count : 0,
    maxFriends: typeof data.maxFriends === 'number' ? data.maxFriends : MAX_FRIENDS,
    offline: Boolean(data.offline),
  };
}

export async function sendFriendRequest(
  token: string,
  target: { targetUserId?: string; targetUid?: string }
): Promise<{ ok: boolean; status?: string; error?: string }> {
  const res = await fetch(`${getDefaultApiBase()}/v1/friends/request`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders(token) },
    body: JSON.stringify(target),
  });
  const data = (await res.json().catch(() => ({}))) as { ok?: boolean; status?: string; error?: string };
  if (!res.ok) return { ok: false, error: data.error ?? `HTTP_${res.status}` };
  return { ok: true, status: data.status };
}

export async function respondToFriendRequest(
  token: string,
  friendId: string,
  action: 'ACCEPT' | 'DECLINE'
): Promise<{ ok: boolean; error?: string }> {
  const res = await fetch(`${getDefaultApiBase()}/v1/friends/${encodeURIComponent(friendId)}/respond`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders(token) },
    body: JSON.stringify({ action }),
  });
  const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
  if (!res.ok) return { ok: false, error: data.error ?? `HTTP_${res.status}` };
  return { ok: true };
}

export async function removeFriend(
  token: string,
  friendId: string
): Promise<{ ok: boolean; error?: string }> {
  const res = await fetch(`${getDefaultApiBase()}/v1/friends/${encodeURIComponent(friendId)}`, {
    method: 'DELETE',
    headers: authHeaders(token),
  });
  if (!res.ok) return { ok: false, error: `HTTP_${res.status}` };
  return { ok: true };
}

export function friendErrorMessage(code?: string): string {
  switch (code) {
    case 'FRIEND_LIMIT_REACHED':
      return `Your friend list is full (${MAX_FRIENDS}/${MAX_FRIENDS}). Remove a friend first.`;
    case 'TARGET_FRIEND_LIMIT_REACHED':
      return `That player's friend list is full (${MAX_FRIENDS}/${MAX_FRIENDS}).`;
    case 'BLOCKED':
      return 'Unable to send friend request to this player.';
    case 'TOO_MANY_PENDING_REQUESTS':
      return 'Too many pending requests. Wait for replies first.';
    case 'PLAYER_NOT_FOUND':
      return 'No player found with that UID.';
    default:
      return 'Could not complete friend action. Please try again.';
  }
}
