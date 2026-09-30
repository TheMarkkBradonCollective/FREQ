const base = require('./package.json').build;

module.exports = {
  ...base,
  appId: 'com.freq.broadcast',
  productName: 'FREQ Broadcast Studio',
  extraResources: [
    { from: 'controllers', to: 'controllers' },
    { from: 'roles/broadcast.json', to: 'app-role.json' },
  ],
  win: {
    ...base.win,
    artifactName: 'FREQ-Broadcast-Studio-${version}-Setup.${ext}',
  },
  nsis: {
    ...base.nsis,
    shortcutName: 'FREQ Broadcast Studio',
  },
  portable: {
    artifactName: 'FREQ-Broadcast-Studio-${version}-Portable.exe',
  },
};
