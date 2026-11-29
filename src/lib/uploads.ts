import { isSupabaseConfigured, supabase } from './supabase'

export type UploadKind = 'image' | 'video' | 'doc'

export const UPLOAD_LIMITS: Record<UploadKind, { bytes: number; mime: RegExp; bucket: string; label: string }> = {
  image: { bytes: 5 * 1024 * 1024, mime: /^image\/(jpeg|png|webp|heic)$/i, bucket: 'problem-media', label: 'JPG, PNG, WebP or HEIC · max 5 MB' },
  video: { bytes: 25 * 1024 * 1024, mime: /^video\/(mp4|webm)$/i, bucket: 'problem-media', label: 'MP4 or WebM · max 25 MB' },
  doc: { bytes: 10 * 1024 * 1024, mime: /^(application\/pdf|text\/plain|application\/vnd\.openxmlformats-officedocument\.wordprocessingml\.document)$/i, bucket: 'problem-docs', label: 'PDF, DOCX or TXT · max 10 MB' },
}

export class UploadUnavailableError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'UploadUnavailableError'
  }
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
  if (!rule.mime.test(file.type)) return { ok: false, error: `That file type is not allowed. ${rule.label}.` }
  if (file.size > rule.bytes) return { ok: false, error: `File is too large (${formatBytes(file.size)}). ${rule.label}.` }
  if (file.size === 0) return { ok: false, error: 'That file is empty.' }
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

export interface UploadOptions {
  file: File
  problemId: string
  onProgress?: (pct: number) => void
  signal?: AbortSignal
  attempts?: number
}

export interface UploadResult {
  bucket: string
  path: string
  key: string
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
 * Uploads a file to private Supabase Storage using a short-lived signed upload
 * URL, reporting real progress. Retries transient failures on the same signed
 * URL (resume) instead of re-requesting it.
 *
 * Without configured server credentials this throws UploadUnavailableError —
 * the UI then keeps the file queued locally and says so, rather than pretending
 * an upload happened.
 */
export async function uploadAttachment({ file, problemId, onProgress, signal, attempts = 3 }: UploadOptions): Promise<UploadResult> {
  if (!isSupabaseConfigured) {
    throw new UploadUnavailableError('Private storage is not configured in this build. Your file is kept in this browser draft.')
  }
  const check = validateFile(file)
  if (!check.ok) throw new Error(check.error)

  const { data: auth, error: authError } = await supabase.auth.getUser()
  if (authError || !auth.user) {
    throw new UploadUnavailableError('Sign in with a verified email to upload files to private storage.')
  }

  const bucket = UPLOAD_LIMITS[check.kind].bucket
  const path = `${auth.user.id}/${problemId}/${Date.now()}-${safeFileName(file.name)}`
  const key = uploadKey(file, auth.user.id, problemId)

  let lastError: unknown
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const { data, error } = await supabase.storage.from(bucket).createSignedUploadUrl(path)
      if (error || !data?.signedUrl) throw error ?? new Error('Could not create an upload URL')
      await putWithProgress(data.signedUrl, file, onProgress, signal)
      const { error: metaError } = await supabase.from('problem_media').insert({
        problem_id: problemId,
        uploader_id: auth.user.id,
        bucket,
        object_path: path,
        file_name: file.name,
        mime_type: file.type,
        byte_size: file.size,
      })
      if (metaError) throw metaError
      onProgress?.(100)
      return { bucket, path, key }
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

/** Reads an image into a data URL for a local, non-uploaded preview. */
export function previewDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('Could not read that file'))
    reader.readAsDataURL(file)
  })
}
