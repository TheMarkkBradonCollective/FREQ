const base = require('./package.json').build;

module.exports = {
  ...base,
  appId: 'com.freq.broadcast',
  productName: 'FREQ Broadcast',
  extraResources: [
    { from: 'controllers', to: 'controllers' },
    { from: 'roles/broadcast.json', to: 'app-role.json' },
  ],
  win: {
    ...base.win,
    artifactName: 'FREQ-Broadcast-${version}-Setup.${ext}',
  },
  nsis: {
    ...base.nsis,
    shortcutName: 'FREQ Broadcast',
  },
  portable: {
    artifactName: 'FREQ-Broadcast-${version}-Portable.exe',
  },
};
