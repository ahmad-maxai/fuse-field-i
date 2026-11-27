import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.fuse.fieldi',
  appName: 'FIELD-I',
  webDir: 'dist',
  backgroundColor: '#202124',
  android: {
    allowMixedContent: false,
    backgroundColor: '#202124',
  },
};

export default config;
