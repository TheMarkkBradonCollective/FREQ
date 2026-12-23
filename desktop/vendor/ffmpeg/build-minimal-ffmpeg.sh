#!/usr/bin/env bash
# Cross-builds a minimal Windows x64 ffmpeg.exe with only:
#   - MP3 encoding (libmp3lame) and raw s16le pipe input / mp3 pipe output
#   - DirectShow audio capture + device listing
# Toolchain: llvm-mingw ucrt x86_64 (https://github.com/mstorsjo/llvm-mingw)
# Sources: FFmpeg 6.1.1, LAME 3.100
set -euo pipefail
ROOT=/tmp/ffbuild
export PATH="$ROOT/llvm-mingw-20261215-ucrt-ubuntu-22.04-x86_64/bin:$PATH"
# 1) LAME for Windows (static)
cd "$ROOT/lame-3.100"
./configure --host=x86_64-w64-mingw32 --disable-shared --enable-static --disable-frontend --disable-gtktest --prefix="$ROOT/lame-prefix" CFLAGS="-O2"
make -j4 && make install
# 2) lame.pc so FFmpeg's pkg-config check finds it
mkdir -p "$ROOT/pkgconfig"
cat > "$ROOT/pkgconfig/lame.pc" <<'PC'
prefix=/tmp/ffbuild/lame-prefix
exec_prefix=${prefix}
libdir=${exec_prefix}/lib
includedir=${prefix}/include
Name: lame
Description: MPEG Audio Layer III encoder
Version: 3.100
Libs: -L${libdir} -lmp3lame -lm
Cflags: -I${includedir}
PC
# 3) FFmpeg minimal static build
export PKG_CONFIG_PATH="$ROOT/pkgconfig"
cd "$ROOT/ffmpeg-6.1.1"
./configure \
  --prefix="$ROOT/ffmpeg-prefix" \
  --arch=x86_64 --target-os=mingw32 --enable-cross-compile --cross-prefix=x86_64-w64-mingw32- \
  --cc=x86_64-w64-mingw32-clang --cxx=x86_64-w64-mingw32-clang++ \
  --ar=x86_64-w64-mingw32-ar --ranlib=x86_64-w64-mingw32-ranlib --strip=x86_64-w64-mingw32-strip --windres=x86_64-w64-mingw32-windres \
  --pkg-config=pkg-config --pkg-config-flags="--static" \
  --enable-static --disable-shared --disable-autodetect --disable-everything --disable-x86asm \
  --disable-programs --enable-ffmpeg --disable-ffprobe --disable-ffplay --disable-doc --disable-debug \
  --enable-avdevice --enable-avformat --enable-avcodec --enable-avfilter --enable-swresample \
  --enable-libmp3lame --extra-cflags="-I$ROOT/lame-prefix/include -O2" --extra-ldflags="-L$ROOT/lame-prefix/lib" --extra-libs="-lmp3lame -lm" \
  --enable-decoder=pcm_s16le --enable-encoder=libmp3lame --enable-demuxer=pcm_s16le --enable-muxer=mp3 \
  --enable-protocol=file,pipe,tcp,http,icecast \
  --enable-indev=dshow \
  --enable-filter=aresample,anull,aformat
make -j4
cp ffmpeg.exe /tmp/ffmin/ffmpeg.exe
ls -l /tmp/ffmin/ffmpeg.exe
