FREQ Studio FFmpeg (Windows x64)
===============================

ffmpeg.exe in this folder is a minimal FFmpeg 6.1.1 build for FREQ Studio.
It is 2,479,616 bytes (about 2.4 MB). The full ffmpeg-static download was
82,797,568 bytes (about 80 MB).

What it can do
--------------
- Encode MP3 with libmp3lame (128-320 kbps, 44.1/48 kHz stereo).
- Read raw s16le PCM from stdin (Studio mix) and write MP3 to stdout.
- DirectShow audio capture and device listing on Windows:
  ffmpeg.exe -hide_banner -list_devices true -f dshow -i dummy
- Protocols file, pipe, tcp, http and icecast (kept for the old Icecast path).

That is all FREQ Studio uses FFmpeg for. Track analysis, waveforms and
artwork are done in the app itself.

Build
-----
Built on Linux with llvm-mingw (ucrt) and static LAME 3.100.
The exact script is build-minimal-ffmpeg.sh in this folder.
FFmpeg source: https://ffmpeg.org/releases/ffmpeg-6.1.1.tar.xz (LGPL 2.1+)
LAME source:   https://downloads.sourceforge.net/project/lame/lame/3.100/lame-3.100.tar.gz (LGPL)
The license files shipped with the ffmpeg-static npm package are packed with the app.

Notes
-----
- Windows 10 or newer (ucrt).
- Tested: the same minimal component set encoded raw PCM from stdin to a valid
  128 kbps 48 kHz stereo MP3. The build includes DirectShow capture and
  -list_devices. A live DirectShow capture has not been run in this build
  environment; do one Go Live test on Windows after upgrading.
