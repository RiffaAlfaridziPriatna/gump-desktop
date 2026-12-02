import {clearAlbumCustomLook} from '@lib/culledAlbum/store';
import {customLookFilePath} from '@lib/look/customLookFile';
import type {CustomLook} from '@lib/look/types';
import {whenUploadLookBakeReady} from '@lib/look/uploadLookBake';
import {reportError} from '@lib/observability/reportError';
import {deleteLocalPhotoFile} from '@lib/storage/localStorage';

async function deleteRemovedFile(path: string, albumId: string): Promise<void> {
  try {
    await deleteLocalPhotoFile(path);
  } catch (error) {
    // The preset is already removed; a stale file only costs disk space.
    reportError(error, {
      source: 'remove_album_preset',
      step: 'deleteFile',
      albumId,
    });
  }
}

/**
 * Removes `album.customLook` (falling back to original when it was the album
 * look), then deletes its `.cube` file. `albumFileUri` is any file inside the
 * album folder; the preset path is derived from it. A persist failure keeps the
 * preset and rethrows. Returns the removed preset, or null when there was none.
 */
export async function removeAlbumPreset(
  albumId: string,
  albumFileUri: string,
): Promise<CustomLook | null> {
  const removed = await clearAlbumCustomLook(albumId);
  if (!removed) {
    return null;
  }
  const path = customLookFilePath(albumFileUri, albumId, removed.revision);
  if (!path) {
    reportError(new Error('Preset file is outside the album folder'), {
      source: 'remove_album_preset',
      step: 'locateFile',
      albumId,
    });
    return removed;
  }
  // An upload bake in flight may still read the file; delete it once that ends.
  whenUploadLookBakeReady(albumId, () => {
    deleteRemovedFile(path, albumId);
  });
  return removed;
}
