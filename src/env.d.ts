/// <reference types="vite/client" />
import type { MbApi } from './platform/web'
declare global {
  interface Window {
    mb: MbApi
  }
}
export {}
