import type { CapacitorConfig } from '@capacitor/cli'

// The shell loads the deployed web visitor. Point it at a cloudflared tunnel
// (CAP_SERVER_URL=https://….trycloudflare.com) to see local changes live.
const serverUrl = process.env.CAP_SERVER_URL ?? 'https://gamma.d1wkk955zsue1z.amplifyapp.com'

const config: CapacitorConfig = {
  appId: 'com.inspiratiq.tinymuseums',
  appName: 'Tiny Museum',
  webDir: 'www',
  server: {
    url: serverUrl,
    cleartext: serverUrl.startsWith('http://'),
    allowNavigation: ['tinymuseums.com', '*.tinymuseums.com', '*.amplifyapp.com', '*.trycloudflare.com'],
  },
  ios: {
    contentInset: 'never',
  },
}

export default config
