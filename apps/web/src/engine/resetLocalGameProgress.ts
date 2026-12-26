// Keep unrelated storage and let the existing logout flow remove the session.
export function resetLocalGameProgress(storage: Pick<Storage, 'removeItem'>): void {
  for (const key of ['mrg_progression_v2', 'mrg_progression_owner', 'mrg_profile_extras_v1', 'mrg_magnet_skins_v1']) {
    storage.removeItem(key);
  }
}
