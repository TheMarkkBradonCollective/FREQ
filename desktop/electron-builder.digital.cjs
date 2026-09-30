const base = require('./package.json').build;

module.exports = {
  ...base,
  appId: 'com.freq.digital',
  productName: 'FREQ Digital Studio',
  extraResources: [
    { from: 'controllers', to: 'controllers' },
    { from: 'roles/digital.json', to: 'app-role.json' },
  ],
  win: {
    ...base.win,
    artifactName: 'FREQ-Digital-Studio-${version}-Setup.${ext}',
  },
  nsis: {
    ...base.nsis,
    shortcutName: 'FREQ Digital Studio',
  },
  portable: {
    artifactName: 'FREQ-Digital-Studio-${version}-Portable.exe',
  },
};
