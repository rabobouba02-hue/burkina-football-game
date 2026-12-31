import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'bf.br.burkinafootball',
  appName: 'Burkina Football',
  webDir: 'dist',
  backgroundColor: '#0b1410',
  android: {
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
    backgroundColor: '#0b1410',
  },
  server: {
    androidScheme: 'https',
  },
};

export default config;
