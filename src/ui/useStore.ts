import { useEffect, useState } from 'preact/hooks'
import type { CampaignStore } from '../core/store'

export function useStore(store: CampaignStore) {
  const [, tick] = useState(0)
  useEffect(() => store.subscribe(() => tick((n) => n + 1)), [store])
}
