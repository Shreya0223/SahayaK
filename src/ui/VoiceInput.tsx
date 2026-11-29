import { useMemo, useState } from 'react'
import { Mic, MicOff, Square, TriangleAlert } from 'lucide-react'
import { useSpeechRecognition } from '@/lib/speech'
import type { SpeechLang } from '@/lib/speech'
import { cx } from './common'

function titleFrom(phrase: string): string {
  const first = phrase.split(/[.!?।\n]/)[0]?.trim() ?? ''
  return first.length > 90 ? `${first.slice(0, 87).trim()}…` : first
}

/**
 * Optional voice capture for the report form. Speech fills the *editable*
 * description; nothing is submitted until the citizen reviews it.
 */
export default function VoiceInput({ onTranscript, onUseTitle }: {
  onTranscript: (text: string) => void
  onUseTitle?: (title: string) => void
}) {
  const [lang, setLang] = useState<SpeechLang>('en-IN')
  const [lastPhrase, setLastPhrase] = useState('')
  const speech = useSpeechRecognition({
    lang,
    onFinal: (text) => {
      setLastPhrase(text)
      onTranscript(text)
    },
  })

  const suggestion = useMemo(() => titleFrom(lastPhrase), [lastPhrase])
  const manualNote = 'You can always type or edit the description below — voice is just a shortcut.'

  return (
    <div className="mt-3 rounded-2xl border border-pine-900/10 bg-pine-900/[0.025] p-3.5">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1.5 text-[12px] font-extrabold text-pine-900">
          <Mic size={14} className="text-pine-700" /> Speak your problem
          <span className="chip bg-paper text-[10px] font-semibold text-pine-900/55">optional</span>
        </div>
        <label className="sr-only" htmlFor="voice-lang">Speech language</label>
        <select
          id="voice-lang"
          className="input ml-auto w-auto py-1 text-[11px]"
          value={lang}
          onChange={(e) => { if (speech.listening) speech.stop(); setLang(e.target.value as SpeechLang) }}
        >
          <option value="en-IN">English (India)</option>
          <option value="hi-IN">हिंदी (Hindi)</option>
        </select>
        {speech.listening ? (
          <button type="button" className="btn-secondary px-3 py-1.5 text-[11px]" onClick={speech.stop}>
            <Square size={12} /> Stop
          </button>
        ) : (
          <button
            type="button"
            className="btn-primary px-3 py-1.5 text-[11px]"
            onClick={speech.start}
            aria-describedby="voice-help"
          >
            <Mic size={12} /> Start speaking
          </button>
        )}
      </div>

      <p id="voice-help" className="mt-1.5 text-[11px] leading-relaxed text-pine-900/55">
        {manualNote} Your words appear in the description for you to edit before submitting.
      </p>

      {!speech.supported && (
        <p className="mt-2 flex items-start gap-2 rounded-xl bg-paper px-3 py-2 text-[11px] text-pine-900/65">
          <MicOff size={13} className="mt-0.5 shrink-0" />
          Voice input is not available in this browser. Type the description below — the rest of the form is unchanged.
        </p>
      )}

      {speech.listening && (
        <div aria-live="polite" className="mt-2 flex items-center gap-2 rounded-xl bg-pine-100/70 px-3 py-2 text-[12px] font-semibold text-pine-900">
          <span className="relative flex h-2 w-2">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-pine-600 opacity-70" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-pine-700" />
          </span>
          Listening — speak in short sentences.
          {speech.interim && <span className="min-w-0 flex-1 truncate font-normal text-pine-900/60">“{speech.interim}”</span>}
        </div>
      )}

      {speech.error && (
        <div role="alert" className="mt-2 flex items-start gap-2 rounded-xl border border-peach-300 bg-peach-50 px-3 py-2 text-[11px] font-semibold text-pine-900">
          <TriangleAlert size={13} className="mt-0.5 shrink-0" />
          <div className="min-w-0 flex-1">
            {speech.error}
            <button type="button" className="ml-2 underline" onClick={() => { speech.clearError(); speech.start() }}>
              Retry
            </button>
            <button type="button" className="ml-2 underline" onClick={speech.clearError}>Dismiss</button>
          </div>
        </div>
      )}

      {suggestion && onUseTitle && !speech.listening && (
        <button
          type="button"
          className={cx('mt-2 rounded-full bg-paper px-3 py-1.5 text-[11px] font-bold text-pine-800 ring-1 ring-pine-200 hover:bg-pine-50')}
          onClick={() => onUseTitle(suggestion)}
        >
          Use “{suggestion.slice(0, 46)}{suggestion.length > 46 ? '…' : ''}” as the title
        </button>
      )}
    </div>
  )
}
