import {removeAlbumPreset} from '@lib/look/removeAlbumPreset';
import type {CustomLook} from '@lib/look/types';
import {useCallback} from 'react';

/**
 * Remove preset action for one album. Rejects when the removal cannot be
 * saved; the preset is then still on the album.
 */
export function useRemoveAlbumPreset(albumId: string) {
  const removePreset = useCallback(
    (albumFileUri: string): Promise<CustomLook | null> =>
      removeAlbumPreset(albumId, albumFileUri),
    [albumId],
  );
  return {removePreset};
}
