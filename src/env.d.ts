/// <reference types="vite/client" />

interface Window {
  ManmanPlay?: {
    version: () => string
    checkForUpdate: () => void
  }
  ManmanChat?: {
    status: () => 'ready' | 'missing' | 'partial' | 'unsupported'
    prepare: (id: number, fromFile: boolean) => void
    reply: (id: number, scene: string, history: string, answer: string) => void
    cancel: () => void
    leave: () => void
  }
  manmanChatEvent?: (id: number, state: string, text: string) => void
  ManmanUpdate?: { start: () => void }
  ManmanAndroid?: {
    version?: () => string
    saveNotes: (text: string) => void
  }
  ManmanAudio?: {
    silence: () => void
    transcribe: (token: number, slot: number) => void
    forget: (slot: number) => void
    listen?: (token:number, delay:number)=>void
    setDelay?: (token:number, delay:number)=>void
    sampleRate?: (slot:number)=>number
    sampleChunk?: (slot:number, offset:number)=>string
    record: (token: number, slot: number) => void
    stop: (token: number) => void
    replay: (token: number, slot: number) => void
    clearClips: () => void
    clear: () => void
    settings: () => void
  }
  manmanTranscript?: (token:number, text:string) => void
  manmanInput?: (token:number, source:string)=>void
  manmanAudioEvent?: (token: number, state: string, durationMs: number) => void
  manmanBack?: () => boolean
}
