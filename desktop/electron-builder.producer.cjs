const base = require('./package.json').build;

module.exports = {
  ...base,
  appId: 'com.freq.producer',
  productName: 'FREQ Producer Studio',
  extraResources: [
    { from: 'controllers', to: 'controllers' },
    { from: 'roles/producer.json', to: 'app-role.json' },
  ],
  win: {
    ...base.win,
    artifactName: 'FREQ-Producer-Studio-${version}-Setup.${ext}',
  },
  nsis: {
    ...base.nsis,
    shortcutName: 'FREQ Producer Studio',
  },
  portable: {
    artifactName: 'FREQ-Producer-Studio-${version}-Portable.exe',
  },
};
