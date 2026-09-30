const base = require('./package.json').build;

module.exports = {
  ...base,
  appId: 'com.freq.digital',
  productName: 'FREQ Digital',
  extraResources: [
    { from: 'controllers', to: 'controllers' },
    { from: 'roles/digital.json', to: 'app-role.json' },
  ],
  win: {
    ...base.win,
    artifactName: 'FREQ-Digital-${version}-Setup.${ext}',
  },
  nsis: {
    ...base.nsis,
    shortcutName: 'FREQ Digital',
  },
  portable: {
    artifactName: 'FREQ-Digital-${version}-Portable.exe',
  },
};
