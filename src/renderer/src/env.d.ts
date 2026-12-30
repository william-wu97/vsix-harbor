/// <reference types="vite/client" />

import type { VsixHarborApi } from '@shared/types'

declare global {
  interface Window {
    vsixHarbor: VsixHarborApi
  }
}

export {}
