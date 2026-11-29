import { useCallback, useEffect, useRef, useState } from 'react'

export type SpeechLang = 'en-IN' | 'hi-IN'

interface SpeechResultLike {
  isFinal: boolean
  0: { transcript: string }
}

interface SpeechEventLike {
  resultIndex: number
  results: { length: number; [i: number]: SpeechResultLike }
}

interface SpeechErrorLike {
  error: string
  message?: string
}

interface RecognitionLike {
  lang: string
  continuous: boolean
  interimResults: boolean
  maxAlternatives: number
  start: () => void
  stop: () => void
  abort: () => void
  onresult: ((e: SpeechEventLike) => void) | null
  onerror: ((e: SpeechErrorLike) => void) | null
  onend: (() => void) | null
  onstart: (() => void) | null
}

type RecognitionCtor = new () => RecognitionLike

function getCtor(): RecognitionCtor | null {
  if (typeof window === 'undefined') return null
  const w = window as unknown as {
    SpeechRecognition?: RecognitionCtor
    webkitSpeechRecognition?: RecognitionCtor
  }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null
}

export function speechSupported(): boolean {
  return !!getCtor()
}

/** Human-readable, actionable error for every failure the browser reports. */
export function speechErrorMessage(code: string): string {
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'Microphone permission was denied. Allow access in your browser settings, or type your problem instead.'
    case 'no-speech':
      return 'No speech was detected. Try again a little closer to the microphone, or type your problem.'
    case 'audio-capture':
      return 'No microphone was found on this device. Manual text entry still works.'
    case 'network':
      return 'The speech service could not be reached. Check your connection or type the description manually.'
    case 'language-not-supported':
      return 'This browser does not support the selected language. Try English, or type the description.'
    case 'aborted':
      return ''
    default:
      return 'Voice input stopped unexpectedly. You can retry, or type the description manually.'
  }
}

export interface SpeechState {
  supported: boolean
  listening: boolean
  interim: string
  error: string | null
  start: () => void
  stop: () => void
  clearError: () => void
}

/**
 * Thin, dependency-free wrapper around the browser SpeechRecognition API.
 * Final phrases are handed to `onFinal` (editable text); interim text is shown
 * live but never submitted automatically.
 */
export function useSpeechRecognition({
  lang,
  onFinal,
}: {
  lang: SpeechLang
  onFinal: (text: string) => void
}): SpeechState {
  const supported = speechSupported()
  const [listening, setListening] = useState(false)
  const [interim, setInterim] = useState('')
  const [error, setError] = useState<string | null>(null)
  const recRef = useRef<RecognitionLike | null>(null)
  const wantedRef = useRef(false)
  const finalRef = useRef(onFinal)
  finalRef.current = onFinal

  const stop = useCallback(() => {
    wantedRef.current = false
    setListening(false)
    setInterim('')
    try { recRef.current?.stop() } catch { /* already stopped */ }
  }, [])

  const start = useCallback(() => {
    const Ctor = getCtor()
    if (!Ctor) {
      setError('Voice input is not supported in this browser. Please type your problem — everything else works the same.')
      return
    }
    if (!window.isSecureContext && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') {
      setError('Voice input needs a secure (HTTPS) connection. You can type your problem instead.')
      return
    }
    setError(null)
    setInterim('')
    wantedRef.current = true

    // Reuse one recogniser so permission isn't requested on every phrase.
    if (!recRef.current) {
      const rec = new Ctor()
      rec.continuous = true
      rec.interimResults = true
      rec.maxAlternatives = 1
      rec.onstart = () => setListening(true)
      rec.onresult = (event) => {
        let interimText = ''
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const result = event.results[i]
          const text = result[0]?.transcript ?? ''
          if (result.isFinal) {
            const clean = text.trim()
            if (clean) finalRef.current(clean)
          } else {
            interimText += text
          }
        }
        setInterim(interimText)
      }
      rec.onerror = (event) => {
        const message = speechErrorMessage(event.error)
        if (event.error === 'aborted') return
        wantedRef.current = false
        setListening(false)
        setInterim('')
        if (message) setError(message)
      }
      rec.onend = () => {
        setListening(false)
        setInterim('')
        // Chrome ends the session after silence; restart while the user still wants it.
        if (wantedRef.current) {
          try { rec.start() } catch { wantedRef.current = false }
        }
      }
      recRef.current = rec
    }
    recRef.current.lang = lang
    try {
      recRef.current.start()
    } catch {
      // start() throws if already running; treat as listening.
      setListening(true)
    }
  }, [lang])

  useEffect(() => () => {
    wantedRef.current = false
    try { recRef.current?.abort() } catch { /* ignore */ }
    recRef.current = null
  }, [])

  // Changing language mid-session restarts with the new locale.
  useEffect(() => {
    if (recRef.current && wantedRef.current) recRef.current.lang = lang
  }, [lang])

  return {
    supported, listening, interim, error, start, stop,
    clearError: () => setError(null),
  }
}
