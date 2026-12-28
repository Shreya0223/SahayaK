import { useRef } from 'react'
import { FileText, Film, Image as ImageIcon, Paperclip, RotateCcw, Trash2, UploadCloud } from 'lucide-react'
import { errorMessage } from '@/lib/net'
import { isSupabaseConfigured } from '@/lib/supabase'
import {
  UploadUnavailableError, currentUploaderId, formatBytes, insertProblemMedia, previewDataUrl,
  uploadAttachment, validateFile,
} from '@/lib/uploads'
import type { MediaMetadataRow, UploadKind } from '@/lib/uploads'
import { cx } from './common'

export interface PickedAttachment {
  id: string
  file: File
  name: string
  size: number
  type: string
  kind: UploadKind
  preview?: string
  status: 'ready' | 'uploading' | 'uploaded' | 'queued' | 'failed'
  progress: number
  error?: string
  path?: string
}

const MAX_FILES = 6

const ICON: Record<UploadKind, typeof ImageIcon> = { image: ImageIcon, video: Film, doc: FileText }

export function makeAttachment(file: File): { ok: true; item: PickedAttachment } | { ok: false; error: string } {
  const check = validateFile(file)
  if (!check.ok) return check
  return {
    ok: true,
    item: {
      id: `att_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      file, name: file.name, size: file.size, type: file.type, kind: check.kind,
      status: 'ready', progress: 0,
    },
  }
}

/** Files selected in the browser; upload happens after the problem exists. */
export default function AttachmentField({ items, onChange, onError }: {
  items: PickedAttachment[]
  onChange: (next: PickedAttachment[]) => void
  onError?: (message: string) => void
}) {
  const inputRef = useRef<HTMLInputElement | null>(null)

  const addFiles = async (list: FileList | null) => {
    if (!list?.length) return
    const next = [...items]
    for (const file of Array.from(list)) {
      if (next.length >= MAX_FILES) { onError?.(`You can attach up to ${MAX_FILES} files per problem.`); break }
      const made = makeAttachment(file)
      if (!made.ok) { onError?.(made.error); continue }
      if (next.some((i) => i.name === file.name && i.size === file.size)) {
        onError?.(`“${file.name}” is already attached.`)
        continue
      }
      if (made.item.kind === 'image') {
        try { made.item.preview = await previewDataUrl(file) } catch { /* preview optional */ }
      }
      next.push(made.item)
    }
    onChange(next)
    if (inputRef.current) inputRef.current.value = ''
  }

  const remove = (id: string) => onChange(items.filter((i) => i.id !== id))
  const retry = (id: string) => onChange(items.map((i) => (i.id === id ? { ...i, status: 'ready', error: undefined, progress: 0 } : i)))

  return (
    <div>
      <input
        ref={inputRef} type="file" multiple className="sr-only" id="attachment-input"
        accept="image/jpeg,image/png,image/webp,image/heic,video/mp4,video/webm,application/pdf,text/plain,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        onChange={(e) => { void addFiles(e.target.files) }}
      />
      <label htmlFor="attachment-input"
        className="flex cursor-pointer flex-col items-center gap-1 rounded-2xl border border-dashed border-pine-900/25 px-4 py-5 text-center transition hover:border-pine-500 hover:bg-pine-50/50">
        <UploadCloud size={20} className="text-pine-700" />
        <span className="text-sm font-bold text-pine-900">Add photos, video or documents</span>
        <span className="text-[11px] text-pine-900/55">
          Images 5 MB · video 25 MB · PDF/DOCX/TXT 10 MB · up to {MAX_FILES} files
        </span>
      </label>

      {items.length > 0 && (
        <ul className="mt-3 space-y-2" aria-label="Attached files">
          {items.map((item) => {
            const Icon = ICON[item.kind]
            return (
              <li key={item.id} className="flex items-start gap-3 rounded-xl border border-pine-900/10 bg-paper p-2.5">
                {item.preview ? (
                  <img src={item.preview} alt={`Preview of ${item.name}`} loading="lazy" decoding="async" className="h-12 w-12 shrink-0 rounded-lg object-cover ring-1 ring-pine-900/10" />
                ) : (
                  <span className="grid h-12 w-12 shrink-0 place-items-center rounded-lg bg-pine-900/5 text-pine-700"><Icon size={18} /></span>
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-[13px] font-bold text-ink">{item.name}</span>
                    <span className="chip shrink-0 bg-pine-900/5 text-[10px] text-pine-900/60">{formatBytes(item.size)}</span>
                  </div>
                  {item.status === 'uploading' && (
                    <div className="mt-1.5">
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-pine-900/10">
                        <div className="h-full rounded-full bg-pine-600 transition-all" style={{ width: `${item.progress}%` }} />
                      </div>
                      <span className="text-[10px] font-semibold text-pine-900/50">Uploading… {item.progress}%</span>
                    </div>
                  )}
                  {item.status === 'uploaded' && <p className="mt-0.5 text-[10px] font-bold text-pine-700">✓ Stored in private storage</p>}
                  {item.status === 'queued' && (
                    <p className="mt-0.5 text-[10px] font-semibold text-peach-800">
                      Kept in this browser draft — private storage is not configured for this build.
                    </p>
                  )}
                  {item.status === 'failed' && (
                    <p className="mt-0.5 flex items-center gap-1 text-[10px] font-semibold text-rose-700">
                      {item.error ?? 'Upload failed'} <button className="underline" onClick={() => retry(item.id)}><RotateCcw size={10} className="inline" /> retry</button>
                    </p>
                  )}
                  {item.status === 'ready' && <p className="mt-0.5 text-[10px] text-pine-900/45">Ready — uploads after you submit</p>}
                </div>
                <button onClick={() => remove(item.id)} className="rounded-full p-1.5 text-pine-900/40 hover:bg-rose-50 hover:text-rose-700"
                  aria-label={`Remove ${item.name}`}>
                  <Trash2 size={14} />
                </button>
              </li>
            )
          })}
        </ul>
      )}
      {items.length >= MAX_FILES && <p className="mt-1.5 text-[11px] font-semibold text-pine-900/50">Attachment limit reached.</p>}
    </div>
  )
}

/**
 * Uploads ready attachments to private storage after the problem exists.
 * The uploader is looked up once and all metadata rows are written in one request.
 */
export async function uploadAttachments(
  items: PickedAttachment[],
  problemId: string,
  update: (id: string, patch: Partial<PickedAttachment>) => void,
) {
  const ready = items.filter((i) => i.status === 'ready')
  if (!ready.length) return
  /* Resolve the signed-in user once for the whole batch instead of once per file. */
  const uploaderId = isSupabaseConfigured ? (await currentUploaderId()) ?? undefined : undefined
  const rows: MediaMetadataRow[] = []
  const uploadedIds: string[] = []

  for (const item of ready) {
    update(item.id, { status: 'uploading', progress: 0, error: undefined })
    try {
      const res = await uploadAttachment({
        file: item.file, problemId, userId: uploaderId, skipMetadata: true,
        onProgress: (pct) => update(item.id, { progress: pct }),
      })
      if (res.metadata) {
        rows.push(res.metadata)
        uploadedIds.push(item.id)
      }
      update(item.id, { status: 'uploaded', progress: 100, path: res.path })
    } catch (error) {
      const unavailable = error instanceof UploadUnavailableError
      update(item.id, {
        status: unavailable ? 'queued' : 'failed',
        error: unavailable ? undefined : errorMessage(error, 'Upload failed'),
      })
    }
  }

  if (!rows.length) return
  const { error } = await insertProblemMedia(rows)
  if (error) {
    /* The files are in storage but their records were not saved: tell the user so they can retry. */
    for (const id of uploadedIds) update(id, { status: 'failed', error })
  }
}

export function AttachmentIcon() {
  return <Paperclip size={14} className={cx('text-pine-700')} />
}
