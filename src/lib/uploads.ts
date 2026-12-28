import { isSupabaseConfigured, supabase } from './supabase'

export type UploadKind = 'image' | 'video' | 'doc'

export const UPLOAD_LIMITS: Record<UploadKind, { bytes: number; mime: RegExp; bucket: string; label: string }> = {
  image: { bytes: 5 * 1024 * 1024, mime: /^image\/(jpeg|png|webp|heic)$/i, bucket: 'problem-media', label: 'JPG, PNG, WebP or HEIC · max 5 MB' },
  video: { bytes: 25 * 1024 * 1024, mime: /^video\/(mp4|webm)$/i, bucket: 'problem-media', label: 'MP4 or WebM · max 25 MB' },
  doc: { bytes: 10 * 1024 * 1024, mime: /^(application\/pdf|text\/plain|application\/vnd\.openxmlformats-officedocument\.wordprocessingml\.document)$/i, bucket: 'problem-docs', label: 'PDF, DOCX or TXT · max 10 MB' },
}

/** One canonical extension per allowed type; the stored name is generated from it. */
const EXTENSION_BY_MIME: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/heic': 'heic',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'application/pdf': 'pdf',
  'text/plain': 'txt',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
}

export class UploadUnavailableError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'UploadUnavailableError'
  }
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_RE.test(value)
}

export function fileKind(file: File): UploadKind | null {
  if (file.type.startsWith('image/')) return 'image'
  if (file.type.startsWith('video/')) return 'video'
  if (file.type.startsWith('application/') || file.type.startsWith('text/')) return 'doc'
  return null
}

export function validateFile(file: File): { ok: true; kind: UploadKind } | { ok: false; error: string } {
  const kind = fileKind(file)
  if (!kind) return { ok: false, error: 'Unsupported file type. Add images, MP4/WebM video, PDF, DOCX or TXT.' }
  const rule = UPLOAD_LIMITS[kind]
  const mime = file.type.toLowerCase()
  if (!rule.mime.test(mime)) return { ok: false, error: `That file type is not allowed. ${rule.label}.` }
  if (!EXTENSION_BY_MIME[mime]) return { ok: false, error: `That file type is not allowed. ${rule.label}.` }
  if (file.size > rule.bytes) return { ok: false, error: `File is too large (${formatBytes(file.size)}). ${rule.label}.` }
  if (file.size === 0) return { ok: false, error: 'That file is empty.' }
  /* Path characters and executable-looking names are rejected outright. */
  if (/[\\/\0]/.test(file.name) || /\.(html?|svg|js|mjs|php|exe|sh|bat|cmd)$/i.test(file.name)) {
    return { ok: false, error: 'That file name is not allowed.' }
  }
  return { ok: true, kind }
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export function safeFileName(name: string): string {
  return name
    .normalize('NFKD')
    .replace(/[^\w.\-]+/g, '-')
    .replace(/-+/g, '-')
    .slice(-120)
}

/** Stable key for resuming a failed upload instead of duplicating the file. */
export function uploadKey(file: File, userId: string, problemId: string) {
  return `${userId}:${problemId}:${file.name}:${file.size}:${file.lastModified}`
}

const HEAD_BYTES = 16

const startsWith = (head: Uint8Array, bytes: number[]) =>
  bytes.every((b, i) => head[i] === b)

const ascii = (head: Uint8Array, offset: number, text: string) => {
  for (let i = 0; i < text.length; i += 1) {
    if (head[offset + i] !== text.charCodeAt(i)) return false
  }
  return true
}

/**
 * Checks the real file header against the declared type. Browsers supply
 * `file.type`, but an attacker can send anything, so the bytes must agree.
 * Full malware scanning still belongs on the server (see docs/security).
 */
async function matchesSignature(file: File, mime: string): Promise<boolean> {
  const head = new Uint8Array(await file.slice(0, HEAD_BYTES).arrayBuffer())
  if (head.length < 4) return false
  switch (mime) {
    case 'image/jpeg': return startsWith(head, [0xff, 0xd8, 0xff])
    case 'image/png': return startsWith(head, [0x89, 0x50, 0x4e, 0x47])
    case 'image/webp': return ascii(head, 0, 'RIFF') && ascii(head, 8, 'WEBP')
    case 'image/heic': return ascii(head, 4, 'ftyp') && ['heic', 'heix', 'mif1', 'hevc'].some((b) => ascii(head, 8, b))
    case 'video/mp4': return ascii(head, 4, 'ftyp')
    case 'video/webm': return startsWith(head, [0x1a, 0x45, 0xdf, 0xa3])
    case 'application/pdf': return ascii(head, 0, '%PDF')
    case 'application/vnd.openxmlformats-officedocument.wordprocessingml.document':
      return startsWith(head, [0x50, 0x4b, 0x03, 0x04])
    case 'text/plain': return true
    default: return false
  }
}

export interface UploadOptions {
  file: File
  /** Must be a database UUID. Local draft ids cannot own storage objects. */
  problemId: string
  onProgress?: (pct: number) => void
  signal?: AbortSignal
  attempts?: number
  /** Reuse one resolved user id across a batch instead of calling auth.getUser() per file. */
  userId?: string
  /** Skip the per-file metadata insert so a batch can write one row set at the end. */
  skipMetadata?: boolean
}

export interface UploadResult {
  bucket: string
  path: string
  key: string
  /** Row that describes the stored object; present when the upload succeeded. */
  metadata?: MediaMetadataRow
}

export interface MediaMetadataRow {
  problem_id: string
  uploader_id: string
  bucket: string
  object_path: string
  file_name: string
  mime_type: string
  byte_size: number
}

/* One auth lookup is shared by every file in a short window (and by parallel callers). */
const UPLOADER_TTL_MS = 30_000
let cachedUploader: { id: string; at: number } | null = null
let uploaderInFlight: Promise<string | null> | null = null

/** Returns the signed-in uploader's id once, then reuses it briefly. */
export async function currentUploaderId(): Promise<string | null> {
  if (cachedUploader && Date.now() - cachedUploader.at < UPLOADER_TTL_MS) return cachedUploader.id
  if (!uploaderInFlight) {
    uploaderInFlight = supabase.auth.getUser()
      .then(({ data, error }) => {
        const id = !error && data.user ? data.user.id : null
        cachedUploader = id ? { id, at: Date.now() } : null
        return id
      })
      .catch(() => null)
      .finally(() => { uploaderInFlight = null })
  }
  return uploaderInFlight
}

/** Reset the cached uploader (call on sign-out or account switch). */
export function clearUploadUserCache() {
  cachedUploader = null
  uploaderInFlight = null
}

/** One request for many attachment metadata rows instead of one insert per file. */
export async function insertProblemMedia(rows: MediaMetadataRow[]): Promise<{ error: string | null }> {
  if (!rows.length) return { error: null }
  const { error } = await supabase.from('problem_media').insert(rows)
  return { error: error ? (error.message || 'Could not save attachment details') : null }
}

function putWithProgress(url: string, file: File, onProgress?: (pct: number) => void, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('PUT', url, true)
    xhr.setRequestHeader('Content-Type', file.type)
    xhr.setRequestHeader('x-upsert', 'false')
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onProgress) onProgress(Math.round((e.loaded / e.total) * 100))
    }
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`Upload failed (${xhr.status})`)))
    xhr.onerror = () => reject(new TypeError('Network error during upload'))
    xhr.onabort = () => reject(new DOMException('Aborted', 'AbortError'))
    signal?.addEventListener('abort', () => xhr.abort(), { once: true })
    xhr.send(file)
  })
}

/**
 * Uploads a file to a private Supabase Storage bucket using a short-lived
 * signed upload URL. Object names are random, so a caller cannot overwrite
 * another object or guess an existing one. Files start as `scan_status =
 * 'pending'`; only a trusted server process may mark them clean.
 *
 * Without configured server credentials this throws UploadUnavailableError —
 * the UI then keeps the file queued locally and says so.
 */
export async function uploadAttachment({ file, problemId, onProgress, signal, attempts = 3, userId, skipMetadata = false }: UploadOptions): Promise<UploadResult> {
  if (!isSupabaseConfigured) {
    throw new UploadUnavailableError('Private storage is not configured in this build. Your file is kept in this browser draft.')
  }
  const check = validateFile(file)
  if (!check.ok) throw new Error(check.error)
  if (!isUuid(problemId)) {
    throw new UploadUnavailableError('Save the challenge before attaching media, so the file can be linked to it.')
  }
  if (!(await matchesSignature(file, file.type.toLowerCase()))) {
    throw new Error('That file does not look like a real image, video or document.')
  }

  const uploaderId = userId ?? (await currentUploaderId())
  if (!uploaderId) {
    throw new UploadUnavailableError('Sign in with a verified email to upload files to private storage.')
  }

  const mime = file.type.toLowerCase()
  const bucket = UPLOAD_LIMITS[check.kind].bucket
  const ext = EXTENSION_BY_MIME[mime]
  const objectName = typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
  const path = `${uploaderId}/${problemId}/${objectName}.${ext}`
  const key = uploadKey(file, uploaderId, problemId)
  const metadata: MediaMetadataRow = {
    problem_id: problemId,
    uploader_id: uploaderId,
    bucket,
    object_path: path,
    file_name: safeFileName(file.name),
    mime_type: mime,
    byte_size: file.size,
  }

  let lastError: unknown
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const { data, error } = await supabase.storage.from(bucket).createSignedUploadUrl(path)
      if (error || !data?.signedUrl) throw error ?? new Error('Could not create an upload URL')
      await putWithProgress(data.signedUrl, file, onProgress, signal)
      if (!skipMetadata) {
        const { error: metaError } = await insertProblemMedia([metadata])
        if (metaError) throw new Error(metaError)
      }
      onProgress?.(100)
      return { bucket, path, key, metadata }
    } catch (error) {
      lastError = error
      if (error instanceof DOMException && error.name === 'AbortError') throw error
      if (attempt < attempts) {
        const wait = 500 * 2 ** (attempt - 1) + Math.random() * 300
        await new Promise((r) => setTimeout(r, wait))
      }
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Upload failed after retries')
}

/**
 * Signed download URL for an approved file. `scan_status` must be 'clean';
 * pending or rejected files are never handed out by the app.
 */
export async function mediaDownloadUrl(
  bucket: string,
  objectPath: string,
  scanStatus: string,
): Promise<string> {
  if (scanStatus !== 'clean') throw new UploadUnavailableError('This file is still being scanned.')
  const { data, error } = await supabase.storage.from(bucket).createSignedUrl(objectPath, 60)
  if (error || !data?.signedUrl) throw error ?? new Error('Could not create a download link')
  return data.signedUrl
}

/** Reads an image into a data URL for a local, non-uploaded preview. */
export function previewDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('Could not read that file'))
    reader.readAsDataURL(file)
  })
}
