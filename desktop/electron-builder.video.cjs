const base = require('./package.json').build;

module.exports = {
  ...base,
  appId: 'com.freq.videostudio',
  productName: 'FREQ Video Studio',
  extraResources: [
    { from: 'controllers', to: 'controllers' },
    { from: 'roles/video.json', to: 'app-role.json' },
  ],
  win: {
    ...base.win,
    artifactName: 'FREQ-Video-Studio-${version}-Setup.${ext}',
  },
  nsis: {
    ...base.nsis,
    shortcutName: 'FREQ Video Studio',
  },
  portable: {
    artifactName: 'FREQ-Video-Studio-${version}-Portable.exe',
  },
};
