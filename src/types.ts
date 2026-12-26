export type FileInfo = { path: string; name: string; size: number; ext: string; detected: string; mismatch: boolean; isDir?: boolean };
export type JobUpdate = { id: string; status: 'queued' | 'running' | 'done' | 'error' | 'cancelled'; progress?: number; outputs?: { path: string; size: number }[]; inSize?: number; outSize?: number; error?: string; warnings?: string[]; note?: string };
export type Settings = { theme: 'dark' | 'light'; outDir: string; imageQuality: number; videoPreset: 'high' | 'balanced' | 'small'; pdfDpi: number; ocrLang: string; maxParallel: number };
export type MediaInfo = { error?: string; duration: number; size: number; bitrate: number; video: { codec: string; width: number; height: number; fps: number; bitrate: number } | null; audio: { codec: string; channels: number; sampleRate: number; bitrate: number } | null };
export type ArchiveEntry = { name: string; isDir: boolean; size: number; packed: number; modified: string; encrypted: boolean };
export type StorageInfo = { dbBytes: number; outBytes: number; outFiles: number; capped: boolean };
export type HistoryRow = { id: number; name: string; type: string; orig_format: string; new_format: string; created_at: string; in_size: number; out_size: number; status: string; out_path: string };
export type Stats = { total: number; saved: number; recent: HistoryRow[]; top: { type: string; count: number }[] };
export interface Api {
  pickFiles(kind: string): Promise<FileInfo[]>; pickFolder(): Promise<string | null>;
  inspect(p: string[]): Promise<FileInfo[]>; pathsFor(f: File[]): string[]; thumb(p: string): Promise<string | null>;
  runJobs(j: unknown[]): Promise<void>; cancel(id: string): Promise<void>; cancelAll(): Promise<void>;
  onJobUpdate(cb: (u: JobUpdate) => void): () => void;
  history: { list(q: string, t: string): Promise<HistoryRow[]>; remove(id: number): Promise<void>; clear(): Promise<void> };
  stats(): Promise<Stats>;
  settings: { get(): Promise<Settings>; set(p: Partial<Settings>): Promise<Settings> };
  renameFile(p: string, newName: string): Promise<{ path?: string; name?: string; error?: string }>;
  open(p: string): Promise<void>; show(p: string): Promise<void>;
  appInfo(): Promise<{ version: string; dbPath: string }>;
  thumbs(path: string, token: string, max: number): Promise<void>; thumbsCancel(token: string): Promise<void>;
  onThumb(cb: (t: { token: string; page?: number; total?: number; url?: string; error?: string }) => void): () => void;
  ocrLangs(): Promise<{ code: string; name: string }[]>; openLangFolder(): Promise<void>;
  loStatus(): Promise<{ found: boolean }>; openLoPage(): Promise<void>;
  probe(p: string): Promise<MediaInfo>; mediaUrl(p: string): Promise<string | null>;
  archiveList(p: string, password?: string): Promise<{ error?: string; entries?: ArchiveEntry[]; total?: number; truncated?: boolean }>;
  storageInfo(): Promise<StorageInfo>;
}
declare global { interface Window { api: Api } }
