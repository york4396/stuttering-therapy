/// <reference types="vite/client" />

interface Window {
  ManmanPlay?: {
    version: () => string
    checkForUpdate: () => void
  }
  ManmanAndroid?: {
    version?: () => string
    updatePage?: () => string
    speak: (phrase: string, rate: number, token: number) => void
    silence: () => void
    saveNotes: (text: string) => void
  }
  manmanSpeechEnd?: (token: number, ok: boolean) => void
  manmanBack?: () => boolean
}
