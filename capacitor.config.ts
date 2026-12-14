import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.yourname.circle', // change to your own reverse-domain id before publishing
  appName: 'Circle',
  webDir: 'dist',
  plugins: {
    LocalNotifications: { iconColor: '#2547D0' },
  },
}

export default config
