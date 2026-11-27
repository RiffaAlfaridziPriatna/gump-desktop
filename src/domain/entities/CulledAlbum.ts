import {resolveLookId, type LookId} from '../valueObjects/Look';
import {parseCustomLook, requireCustomLook, type CustomLook} from '../valueObjects/LookFinishing';
import {
  DEFAULT_AI_SELECTION_LEVEL,
  isAiSelectionLevel,
  type AiSelectionLevel,
} from '../valueObjects/AiSelection';
export class AlbumCover {
  readonly thumbnail: string | null;
  readonly small: string | null;
  readonly medium: string | null;
  readonly large: string | null;

  constructor(data: {
    thumbnail?: string | null;
    small?: string | null;
    medium?: string | null;
    large?: string | null;
  }) {
    this.thumbnail = data.thumbnail ?? null;
    this.small = data.small ?? null;
    this.medium = data.medium ?? null;
    this.large = data.large ?? null;
  }

  static fromPlain(data: any): AlbumCover {
    if (!data) {
      return new AlbumCover({});
    }
    return new AlbumCover(data);
  }

  toPlain(): any {
    return {
      thumbnail: this.thumbnail,
      small: this.small,
      medium: this.medium,
      large: this.large,
    };
  }
}

export class CulledAlbum {
  readonly albumId: string;
  readonly name: string;
  readonly title: string | null;
  readonly cover: AlbumCover;
  readonly coverMobile: AlbumCover;
  readonly link: string;
  readonly createdAt: string;

  private _cullingCompleted: boolean;
  private _cullingHasUploads: boolean;
  private _nextFaceClusterId: number;
  private _nextPhotoBatchId: number;
  private _defaultLookId: LookId = 'original';
  private _customLook: CustomLook | null;
  private _aiSelectionLevel: AiSelectionLevel;
  private _totalPhotos: number;
  private _totalStorage: number;
  private _syncedMediaCount: number | null;
  private _syncedStorageGb: number | null;
  private _cullingStats: Record<string, number> | null;
  private _cullingKeyFaces: unknown[] | null;
  private _cullingDuplicateGroups: unknown[] | null;
  private _lastCullFilters: Record<string, boolean> | null;

  constructor(data: {
    albumId: string;
    name: string;
    title?: string | null;
    cover: AlbumCover;
    coverMobile: AlbumCover;
    link: string;
    createdAt?: string;
    cullingCompleted?: boolean;
    cullingHasUploads?: boolean;
    nextFaceClusterId?: number;
    nextPhotoBatchId?: number;
    defaultLookId?: unknown;
    customLook?: unknown;
    aiSelectionLevel?: unknown;
    totalPhotos?: number;
    totalStorage?: number;
    syncedMediaCount?: number | null;
    syncedStorageGb?: number | null;
    cullingStats?: Record<string, number> | null;
    cullingKeyFaces?: unknown[] | null;
    cullingDuplicateGroups?: unknown[] | null;
    lastCullFilters?: Record<string, boolean> | null;
  }) {
    this.albumId = data.albumId;
    this.name = data.name;
    this.title = data.title ?? null;
    this.cover = data.cover;
    this.coverMobile = data.coverMobile;
    this.link = data.link;
    this.createdAt = data.createdAt ?? new Date().toISOString();

    this._cullingCompleted = data.cullingCompleted ?? false;
    this._cullingHasUploads = data.cullingHasUploads ?? false;
    this._nextFaceClusterId = data.nextFaceClusterId ?? 0;
    this._nextPhotoBatchId =
      typeof data.nextPhotoBatchId === 'number' &&
      Number.isFinite(data.nextPhotoBatchId) &&
      data.nextPhotoBatchId >= 1
        ? data.nextPhotoBatchId
        : 1;
    this._customLook = parseCustomLook(data.customLook);
    this.setDefaultLookId(data.defaultLookId);
    this._aiSelectionLevel = isAiSelectionLevel(data.aiSelectionLevel)
      ? data.aiSelectionLevel
      : DEFAULT_AI_SELECTION_LEVEL;
    this._totalPhotos = data.totalPhotos ?? 0;
    this._totalStorage = data.totalStorage ?? 0;
    this._syncedMediaCount = data.syncedMediaCount ?? null;
    this._syncedStorageGb = data.syncedStorageGb ?? null;
    this._cullingStats = data.cullingStats ?? null;
    this._cullingKeyFaces = data.cullingKeyFaces ?? null;
    this._cullingDuplicateGroups = data.cullingDuplicateGroups ?? null;
    this._lastCullFilters = data.lastCullFilters ?? null;
  }

  get cullingCompleted(): boolean {
    return this._cullingCompleted;
  }

  get cullingHasUploads(): boolean {
    return this._cullingHasUploads;
  }

  get nextFaceClusterId(): number {
    return this._nextFaceClusterId;
  }

  get nextPhotoBatchId(): number {
    return this._nextPhotoBatchId;
  }

  get defaultLookId(): LookId {
    return this._defaultLookId;
  }
  get customLook(): CustomLook | null {
    return this._customLook;
  }

  get aiSelectionLevel(): AiSelectionLevel {
    return this._aiSelectionLevel;
  }

  get totalPhotos(): number {
    return this._totalPhotos;
  }

  get totalStorage(): number {
    return this._totalStorage;
  }

  get syncedMediaCount(): number | null {
    return this._syncedMediaCount;
  }

  get syncedStorageGb(): number | null {
    return this._syncedStorageGb;
  }

  get cullingStats(): Record<string, number> | null {
    return this._cullingStats;
  }

  get cullingKeyFaces(): unknown[] | null {
    return this._cullingKeyFaces;
  }

  get cullingDuplicateGroups(): unknown[] | null {
    return this._cullingDuplicateGroups;
  }

  get lastCullFilters(): Record<string, boolean> | null {
    return this._lastCullFilters;
  }

  markCullingCompleted(): void {
    this._cullingCompleted = true;
  }

  setCullingSummary(
    stats: Record<string, number> | null,
    keyFaces: unknown[] | null,
  ): void {
    this._cullingStats = stats;
    this._cullingKeyFaces = keyFaces;
  }

  setCullingDuplicateGroups(groups: unknown[] | null): void {
    this._cullingDuplicateGroups = groups;
  }

  markHasUploads(): void {
    this._cullingHasUploads = true;
  }

  setLastCullFilters(filters: Record<string, boolean> | null): void {
    this._lastCullFilters = filters;
  }

  incrementFaceClusterId(): number {
    const current = this._nextFaceClusterId;
    this._nextFaceClusterId += 1;
    return current;
  }

  setNextPhotoBatchId(nextPhotoBatchId: number): void {
    if (
      typeof nextPhotoBatchId === 'number' &&
      Number.isFinite(nextPhotoBatchId) &&
      nextPhotoBatchId >= 1
    ) {
      this._nextPhotoBatchId = nextPhotoBatchId;
    }
  }

  setDefaultLookId(lookId: unknown): void {
    this._defaultLookId = resolveLookId(lookId, this._customLook !== null);
  }

  replaceCustomLook(customLook: CustomLook): void {
    this._customLook = requireCustomLook(customLook);
  }

  removeCustomLook(): void {
    this._customLook = null;
    this.setDefaultLookId(this._defaultLookId);
  }

  setAiSelectionLevel(level: unknown): void {
    this._aiSelectionLevel = isAiSelectionLevel(level)
      ? level
      : DEFAULT_AI_SELECTION_LEVEL;
  }

  updateTotals(photoCount: number, storageBytes: number): void {
    this._totalPhotos = photoCount;
    this._totalStorage = storageBytes;
  }

  updateSyncedData(mediaCount: number, storageGb: number): void {
    this._syncedMediaCount = mediaCount;
    this._syncedStorageGb = storageGb;
  }

  toPlain(): any {
    return {
      albumId: this.albumId,
      name: this.name,
      title: this.title,
      cover: this.cover.toPlain(),
      coverMobile: this.coverMobile.toPlain(),
      link: this.link,
      createdAt: this.createdAt,
      cullingCompleted: this._cullingCompleted,
      cullingHasUploads: this._cullingHasUploads,
      nextFaceClusterId: this._nextFaceClusterId,
      nextPhotoBatchId: this._nextPhotoBatchId,
      defaultLookId: this._defaultLookId,
      customLook: this._customLook,
      aiSelectionLevel: this._aiSelectionLevel,
      totalPhotos: this._totalPhotos,
      totalStorage: this._totalStorage,
      syncedMediaCount: this._syncedMediaCount,
      syncedStorageGb: this._syncedStorageGb,
      cullingStats: this._cullingStats,
      cullingKeyFaces: this._cullingKeyFaces,
      cullingDuplicateGroups: this._cullingDuplicateGroups,
      lastCullFilters: this._lastCullFilters,
    };
  }

  static fromPlain(data: any): CulledAlbum {
    return new CulledAlbum({
      albumId: data.albumId || data.id,
      name: data.name,
      title: data.title,
      cover: AlbumCover.fromPlain(data.cover),
      coverMobile: AlbumCover.fromPlain(data.coverMobile),
      link: data.link,
      createdAt: data.createdAt,
      cullingCompleted: data.cullingCompleted,
      cullingHasUploads: data.cullingHasUploads,
      nextFaceClusterId: data.nextFaceClusterId,
      nextPhotoBatchId: data.nextPhotoBatchId,
      defaultLookId: data.defaultLookId,
      customLook: data.customLook,
      aiSelectionLevel: data.aiSelectionLevel,
      totalPhotos: data.totalPhotos,
      totalStorage: data.totalStorage,
      syncedMediaCount: data.syncedMediaCount,
      syncedStorageGb: data.syncedStorageGb,
      cullingStats: data.cullingStats ?? null,
      cullingKeyFaces: data.cullingKeyFaces ?? null,
      cullingDuplicateGroups: data.cullingDuplicateGroups ?? null,
      lastCullFilters: data.lastCullFilters ?? null,
    });
  }
}
