import {clearAlbumCustomLook} from '../src/lib/culledAlbum/store';
import {removeAlbumPreset} from '../src/lib/look/removeAlbumPreset';
import {whenUploadLookBakeReady} from '../src/lib/look/uploadLookBake';
import {reportError} from '../src/lib/observability/reportError';
import {deleteLocalPhotoFile} from '../src/lib/storage/localStorage';

jest.mock('../src/lib/culledAlbum/store', () => ({
  clearAlbumCustomLook: jest.fn(),
}));
jest.mock('../src/lib/look/uploadLookBake', () => ({
  whenUploadLookBakeReady: jest.fn(),
}));
jest.mock('../src/lib/observability/reportError', () => ({
  reportError: jest.fn(),
}));
jest.mock('../src/lib/storage/localStorage', () => ({
  ...jest.requireActual('../src/lib/storage/localStorage'),
  deleteLocalPhotoFile: jest.fn(),
}));

const ALBUM = 'album-1';
const PHOTO = 'file:///root/culling-albums/album-1/photos/a.jpg';
const PRESET = {name: 'One', revision: 'r1', finishing: null};

const clear = clearAlbumCustomLook as jest.Mock;
const remove = deleteLocalPhotoFile as jest.Mock;
const report = reportError as jest.Mock;
const whenReady = whenUploadLookBakeReady as jest.Mock;

async function flush(): Promise<void> {
  await new Promise<void>(resolve => setImmediate(resolve));
}

beforeEach(() => {
  jest.clearAllMocks();
  clear.mockResolvedValue(PRESET);
  remove.mockResolvedValue(undefined);
  whenReady.mockImplementation((_album: string, onReady: () => void) => {
    onReady();
    return () => undefined;
  });
});

describe('removeAlbumPreset', () => {
  it('removes the preset, then deletes its .cube file', async () => {
    await expect(removeAlbumPreset(ALBUM, PHOTO)).resolves.toEqual(PRESET);
    await flush();
    expect(clear).toHaveBeenCalledWith(ALBUM);
    expect(remove).toHaveBeenCalledWith(
      '/root/culling-albums/album-1/looks/custom-r1.cube',
    );
    expect(report).not.toHaveBeenCalled();
  });

  it('waits for an upload bake in flight before deleting the file', async () => {
    let finish: () => void = () => undefined;
    whenReady.mockImplementation((_album: string, onReady: () => void) => {
      finish = onReady;
      return () => undefined;
    });
    await removeAlbumPreset(ALBUM, PHOTO);
    expect(remove).not.toHaveBeenCalled();
    finish();
    await flush();
    expect(remove).toHaveBeenCalledTimes(1);
  });

  it('does nothing else when there was no preset', async () => {
    clear.mockResolvedValue(null);
    await expect(removeAlbumPreset(ALBUM, PHOTO)).resolves.toBeNull();
    expect(remove).not.toHaveBeenCalled();
  });

  it('rethrows a persist failure and deletes nothing', async () => {
    clear.mockRejectedValue(new Error('sqlite'));
    await expect(removeAlbumPreset(ALBUM, PHOTO)).rejects.toThrow('sqlite');
    expect(remove).not.toHaveBeenCalled();
  });

  it('reports a file delete failure without failing the removal', async () => {
    const failure = new Error('disk');
    remove.mockRejectedValue(failure);
    await expect(removeAlbumPreset(ALBUM, PHOTO)).resolves.toEqual(PRESET);
    await flush();
    expect(report).toHaveBeenCalledWith(
      failure,
      expect.objectContaining({step: 'deleteFile', albumId: ALBUM}),
    );
  });

  it('reports a file outside the album folder and keeps the removal', async () => {
    await expect(
      removeAlbumPreset(ALBUM, 'file:///elsewhere/a.jpg'),
    ).resolves.toEqual(PRESET);
    expect(remove).not.toHaveBeenCalled();
    expect(report).toHaveBeenCalledWith(
      expect.any(Error),
      expect.objectContaining({step: 'locateFile'}),
    );
  });
});
