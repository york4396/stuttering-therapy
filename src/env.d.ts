/// <reference types="vite/client" />

interface Window {
  ManmanPlay?: {
    version: () => string
    checkForUpdate: () => void
  }
  ManmanAndroid?: {
    version?: () => string
    updatePage?: () => string
    saveNotes: (text: string) => void
  }
  ManmanAudio?: {
    speak: (phrase: string, rate: number, token: number) => void
    silence: () => void
    record: (token: number) => void
    stop: (token: number) => void
    replay: (token: number) => void
    clear: () => void
    settings: () => void
  }
  manmanAudioEvent?: (token: number, state: string, durationMs: number) => void
  manmanBack?: () => boolean
}
