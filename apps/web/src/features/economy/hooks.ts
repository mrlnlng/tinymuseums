'use client'

import { useSyncExternalStore } from 'react'
import { getWalletSnapshot, subscribeWallet, type WalletSnapshot } from './store'

const serverSnapshot: WalletSnapshot = { isMember: false, balance: null, items: [], bait: {}, today: null }

export function useWallet(): WalletSnapshot {
  return useSyncExternalStore(subscribeWallet, getWalletSnapshot, () => serverSnapshot)
}
