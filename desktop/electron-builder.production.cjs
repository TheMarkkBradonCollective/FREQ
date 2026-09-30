const base = require('./package.json').build;

module.exports = {
  ...base,
  appId: 'com.freq.production',
  productName: 'FREQ Sound Studio',
  extraResources: [
    { from: 'controllers', to: 'controllers' },
    { from: 'roles/production.json', to: 'app-role.json' },
    { from: '../dist', to: 'web' },
  ],
  win: {
    ...base.win,
    artifactName: 'FREQ-Sound-Studio-${version}-Setup.${ext}',
  },
  nsis: {
    ...base.nsis,
    shortcutName: 'FREQ Sound Studio',
  },
  portable: {
    artifactName: 'FREQ-Sound-Studio-${version}-Portable.exe',
  },
};
