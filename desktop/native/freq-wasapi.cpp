// FREQ Studio native multi-channel WASAPI helper.
//
// Opens one Windows render endpoint directly with WASAPI (shared or exclusive)
// and writes four interleaved 32-bit float channels received on stdin:
//   input packet frame = [master L, master R, cue L, cue R] at 48 kHz
// Output channel routing defaults to master -> channels 1/2, cue -> channels 3/4.
// On controllers such as the Pioneer DDJ-RB and DDJ-1000, USB channels 3/4 are
// the PHONES jack. Chromium cannot select channels 3/4 of one stereo endpoint,
// so this helper is the only part of Studio that talks to the multi-channel
// device directly.
//
// Control output is one JSON object per line on stdout:
//   {"type":"device",...}      from --list
//   {"type":"ready",...}       after a device opened
//   {"type":"error","message":...}
//
// Build (Windows, MSVC): see scripts/build-native-win.mjs.

#define WIN32_LEAN_AND_MEAN
#define NOMINMAX
#include <windows.h>
#include <mmreg.h>
#include <initguid.h>
#include <mmdeviceapi.h>
#include <audioclient.h>
#include <avrt.h>
#include <propsys.h>
#include <propvarutil.h>
#include <functiondiscoverykeys_devpkey.h>
#include <wrl/client.h>

#include <io.h>
#include <fcntl.h>
#include <atomic>
#include <cmath>
#include <cstdio>
#include <cwchar>
#include <cstdlib>
#include <cstring>
#include <memory>
#include <mutex>
#include <string>
#include <thread>
#include <vector>

using Microsoft::WRL::ComPtr;

// IEEE float / quad speaker constants (avoid depending on optional ks GUID libs).
static const GUID kIeeeFloatSubtype = {0x00000003, 0x0000, 0x0010, {0x80, 0x00, 0x00, 0xaa, 0x00, 0x38, 0x9b, 0x71}};
static const DWORD kSpeakerQuadMask = 0x33;

static std::atomic<bool> g_inputClosed{false};

static std::string toUtf8(const wchar_t* text) {
  if (!text) return std::string();
  int need = WideCharToMultiByte(CP_UTF8, 0, text, -1, nullptr, 0, nullptr, nullptr);
  if (need <= 1) return std::string();
  std::string out(static_cast<size_t>(need - 1), '\0');
  WideCharToMultiByte(CP_UTF8, 0, text, -1, &out[0], need - 1, nullptr, nullptr);
  return out;
}

static std::wstring toWide(const std::string& text) {
  if (text.empty()) return std::wstring();
  int need = MultiByteToWideChar(CP_UTF8, 0, text.c_str(), -1, nullptr, 0);
  if (need <= 1) return std::wstring();
  std::wstring out(static_cast<size_t>(need - 1), L'\0');
  MultiByteToWideChar(CP_UTF8, 0, text.c_str(), -1, &out[0], need - 1);
  return out;
}

static std::string jsonEscape(const std::string& value) {
  std::string out;
  out.reserve(value.size() + 8);
  for (unsigned char c : value) {
    switch (c) {
      case '"': out += "\\\""; break;
      case '\\': out += "\\\\"; break;
      case '\b': out += "\\b"; break;
      case '\f': out += "\\f"; break;
      case '\n': out += "\\n"; break;
      case '\r': out += "\\r"; break;
      case '\t': out += "\\t"; break;
      default:
        if (c < 0x20) {
          char buf[8];
          std::snprintf(buf, sizeof(buf), "\\u%04x", static_cast<unsigned>(c));
          out += buf;
        } else {
          out.push_back(static_cast<char>(c));
        }
    }
  }
  return out;
}

static void emitLine(const std::string& json) {
  std::fwrite(json.data(), 1, json.size(), stdout);
  std::fputc('\n', stdout);
  std::fflush(stdout);
}

static void emitError(const std::string& code, const std::string& message) {
  emitLine("{\"type\":\"error\",\"code\":\"" + jsonEscape(code) + "\",\"message\":\"" + jsonEscape(message) + "\"}");
}

static std::string hresultText(HRESULT hr) {
  char buf[32];
  std::snprintf(buf, sizeof(buf), "0x%08X", static_cast<unsigned>(hr));
  return std::string(buf);
}

static std::string friendlyName(IMMDevice* device) {
  std::string fallback = "Audio output";
  ComPtr<IPropertyStore> store;
  if (device && SUCCEEDED(device->OpenPropertyStore(STGM_READ, &store)) && store) {
    PROPVARIANT value;
    PropVariantInit(&value);
    if (SUCCEEDED(store->GetValue(PKEY_Device_FriendlyName, &value)) && value.vt == VT_LPWSTR && value.pwszVal) {
      fallback = toUtf8(value.pwszVal);
    }
    PropVariantClear(&value);
  }
  return fallback;
}

static std::string endpointId(IMMDevice* device) {
  LPWSTR id = nullptr;
  if (device && SUCCEEDED(device->GetId(&id)) && id) {
    std::string out = toUtf8(id);
    CoTaskMemFree(id);
    return out;
  }
  return std::string();
}

static bool isFloat32Format(const WAVEFORMATEX* format) {
  if (!format || format->wBitsPerSample != 32) return false;
  if (format->wFormatTag == WAVE_FORMAT_IEEE_FLOAT) return true;
  if (format->wFormatTag == WAVE_FORMAT_EXTENSIBLE && format->cbSize >= 22) {
    const auto* ext = reinterpret_cast<const WAVEFORMATEXTENSIBLE*>(format);
    return IsEqualGUID(ext->SubFormat, kIeeeFloatSubtype) != 0;
  }
  return false;
}

static WAVEFORMATEXTENSIBLE makeQuadFloatFormat(DWORD rate) {
  WAVEFORMATEXTENSIBLE f;
  std::memset(&f, 0, sizeof(f));
  f.Format.wFormatTag = WAVE_FORMAT_EXTENSIBLE;
  f.Format.nChannels = 4;
  f.Format.nSamplesPerSec = rate;
  f.Format.wBitsPerSample = 32;
  f.Format.nBlockAlign = static_cast<WORD>(4 * 4);
  f.Format.nAvgBytesPerSec = rate * 4 * 4;
  f.Format.cbSize = sizeof(WAVEFORMATEXTENSIBLE) - sizeof(WAVEFORMATEX);
  f.Samples.wValidBitsPerSample = 32;
  f.dwChannelMask = kSpeakerQuadMask;
  f.SubFormat = kIeeeFloatSubtype;
  return f;
}

static bool supportsExclusiveQuad(IAudioClient* client, DWORD onlyRate = 0) {
  if (!client) return false;
  const DWORD rates[] = {onlyRate ? onlyRate : 48000, onlyRate ? onlyRate : 44100};
  const int rateCount = onlyRate ? 1 : 2;
  for (int r = 0; r < rateCount; r += 1) {
    const DWORD rate = rates[r];
    WAVEFORMATEXTENSIBLE want = makeQuadFloatFormat(rate);
    WAVEFORMATEX* closest = nullptr;
    HRESULT hr = client->IsFormatSupported(AUDCLNT_SHAREMODE_EXCLUSIVE, reinterpret_cast<WAVEFORMATEX*>(&want), &closest);
    if (closest) CoTaskMemFree(closest);
    if (SUCCEEDED(hr)) return true;
  }
  return false;
}

static int runList() {
  ComPtr<IMMDeviceEnumerator> enumerator;
  HRESULT hr = CoCreateInstance(__uuidof(MMDeviceEnumerator), nullptr, CLSCTX_ALL, IID_PPV_ARGS(&enumerator));
  if (FAILED(hr)) {
    emitError("com", "Could not open the Windows audio device list (" + hresultText(hr) + ").");
    return 2;
  }
  std::string defaultId;
  {
    ComPtr<IMMDevice> def;
    if (SUCCEEDED(enumerator->GetDefaultAudioEndpoint(eRender, eConsole, &def)) && def) defaultId = endpointId(def.Get());
  }
  ComPtr<IMMDeviceCollection> collection;
  hr = enumerator->EnumAudioEndpoints(eRender, DEVICE_STATE_ACTIVE, &collection);
  if (FAILED(hr) || !collection) {
    emitError("enum", "Windows did not return any audio output endpoints (" + hresultText(hr) + ").");
    return 2;
  }
  UINT count = 0;
  collection->GetCount(&count);
  int emitted = 0;
  for (UINT i = 0; i < count; i += 1) {
    ComPtr<IMMDevice> device;
    if (FAILED(collection->Item(i, &device)) || !device) continue;
    const std::string id = endpointId(device.Get());
    const std::string name = friendlyName(device.Get());
    int channels = 0;
    int rate = 0;
    bool exclusive = false;
    ComPtr<IAudioClient> client;
    if (SUCCEEDED(device->Activate(__uuidof(IAudioClient), CLSCTX_ALL, nullptr, reinterpret_cast<void**>(client.GetAddressOf()))) && client) {
      WAVEFORMATEX* mix = nullptr;
      if (SUCCEEDED(client->GetMixFormat(&mix)) && mix) {
        channels = static_cast<int>(mix->nChannels);
        rate = static_cast<int>(mix->nSamplesPerSec);
        CoTaskMemFree(mix);
      }
      exclusive = supportsExclusiveQuad(client.Get());
    }
    const std::string line = "{\"type\":\"device\",\"id\":\"" + jsonEscape(id) +
      "\",\"name\":\"" + jsonEscape(name) +
      "\",\"channels\":" + std::to_string(channels) +
      ",\"rate\":" + std::to_string(rate) +
      ",\"exclusiveChannels\":" + std::to_string(exclusive ? 4 : 0) +
      ",\"isDefault\":" + (id == defaultId && !id.empty() ? "true" : "false") + "}";
    emitLine(line);
    emitted += 1;
  }
  emitLine("{\"type\":\"list\",\"ok\":true,\"count\":" + std::to_string(emitted) + "}");
  return 0;
}

class FrameRing {
 public:
  explicit FrameRing(size_t capacityFrames) : cap_(capacityFrames < 64 ? 64 : capacityFrames), data_(cap_ * 4, 0.0f) {}

  void push(const float* frames, size_t count) {
    if (!frames || count == 0) return;
    std::lock_guard<std::mutex> lock(mutex_);
    if (count >= cap_) {
      // Keep only the newest frames so latency never builds up.
      frames += (count - cap_) * 4;
      count = cap_;
      write_ = 0;
      read_ = 0;
      count_ = 0;
    }
    for (size_t i = 0; i < count; i += 1) {
      if (count_ == cap_) {
        read_ = (read_ + 1) % cap_;
        count_ -= 1;
      }
      std::memcpy(&data_[write_ * 4], frames + i * 4, sizeof(float) * 4);
      write_ = (write_ + 1) % cap_;
      count_ += 1;
    }
  }

  bool pop(float out[4]) {
    std::lock_guard<std::mutex> lock(mutex_);
    if (count_ == 0) return false;
    std::memcpy(out, &data_[read_ * 4], sizeof(float) * 4);
    read_ = (read_ + 1) % cap_;
    count_ -= 1;
    return true;
  }

 private:
  size_t cap_;
  std::vector<float> data_;
  size_t read_ = 0;
  size_t write_ = 0;
  size_t count_ = 0;
  std::mutex mutex_;
};

struct ChannelMap {
  int masterL = 0;
  int masterR = 1;
  int cueL = 2;
  int cueR = 3;
};

static bool parsePair(const std::wstring& text, int& left, int& right) {
  int a = -1;
  int b = -1;
  if (swscanf_s(text.c_str(), L"%d,%d", &a, &b) != 2) return false;
  if (a < 0 || b < 0 || a > 3 || b > 3 || a == b) return false;
  left = a;
  right = b;
  return true;
}

static void fillOutputBuffer(float* out, UINT32 frames, int outChannels, const ChannelMap& map, FrameRing& ring) {
  if (!out || outChannels <= 0) return;
  for (UINT32 i = 0; i < frames; i += 1) {
    float frame[4] = {0.0f, 0.0f, 0.0f, 0.0f};
    ring.pop(frame);
    float* target = out + static_cast<size_t>(i) * static_cast<size_t>(outChannels);
    for (int ch = 0; ch < outChannels; ch += 1) target[ch] = 0.0f;
    auto put = [&](int channel, float value) {
      if (channel < 0 || channel >= outChannels) return;
      if (!std::isfinite(value)) value = 0.0f;
      if (value > 1.0f) value = 1.0f;
      if (value < -1.0f) value = -1.0f;
      target[channel] = value;
    };
    put(map.masterL, frame[0]);
    put(map.masterR, frame[1]);
    put(map.cueL, frame[2]);
    put(map.cueR, frame[3]);
  }
}

static int runPlayback(const std::string& deviceArg, const std::string& requestedMode, const std::string& masterArg,
                       const std::string& cueArg, int bufferFrames, int requestedRate) {
  int streamRate = requestedRate;
  if (streamRate < 8000 || streamRate > 192000) streamRate = 48000;
  ChannelMap map;
  if (!parsePair(toWide(masterArg), map.masterL, map.masterR) || !parsePair(toWide(cueArg), map.cueL, map.cueR)) {
    emitError("channels", "Master and cue channels must each be a pair of different numbers from 0 to 3.");
    return 2;
  }
  if (bufferFrames < 64) bufferFrames = 64;
  if (bufferFrames > 8192) bufferFrames = 8192;
  const bool wantExclusive = requestedMode == "exclusive";

  ComPtr<IMMDeviceEnumerator> enumerator;
  HRESULT hr = CoCreateInstance(__uuidof(MMDeviceEnumerator), nullptr, CLSCTX_ALL, IID_PPV_ARGS(&enumerator));
  if (FAILED(hr)) {
    emitError("com", "Could not start Windows audio (" + hresultText(hr) + ").");
    return 2;
  }
  ComPtr<IMMDevice> device;
  if (deviceArg.empty() || deviceArg == "default") {
    hr = enumerator->GetDefaultAudioEndpoint(eRender, eConsole, &device);
    if (FAILED(hr) || !device) {
      emitError("device", "No default Windows audio output is available.");
      return 2;
    }
  } else {
    const std::wstring wideId = toWide(deviceArg);
    hr = enumerator->GetDevice(wideId.c_str(), &device);
    if (FAILED(hr) || !device) {
      // The caller may have passed a friendly name instead of an endpoint id.
      ComPtr<IMMDeviceCollection> collection;
      if (SUCCEEDED(enumerator->EnumAudioEndpoints(eRender, DEVICE_STATE_ACTIVE, &collection)) && collection) {
        UINT count = 0;
        collection->GetCount(&count);
        for (UINT i = 0; i < count && !device; i += 1) {
          ComPtr<IMMDevice> candidate;
          if (FAILED(collection->Item(i, &candidate)) || !candidate) continue;
          if (friendlyName(candidate.Get()) == deviceArg) device = candidate;
        }
      }
    }
    if (!device) {
      emitError("device", "The selected controller audio output is not connected. Plug the controller back in and press Refresh.");
      return 2;
    }
  }
  const std::string deviceId = endpointId(device.Get());
  const std::string deviceName = friendlyName(device.Get());

  ComPtr<IAudioClient> client;
  hr = device->Activate(__uuidof(IAudioClient), CLSCTX_ALL, nullptr, reinterpret_cast<void**>(client.GetAddressOf()));
  if (FAILED(hr) || !client) {
    emitError("activate", "Could not open " + deviceName + " (" + hresultText(hr) + ").");
    return 3;
  }

  WAVEFORMATEX* mixFormat = nullptr;
  int mixChannels = 0;
  int mixRate = 0;
  if (SUCCEEDED(client->GetMixFormat(&mixFormat)) && mixFormat) {
    mixChannels = static_cast<int>(mixFormat->nChannels);
    mixRate = static_cast<int>(mixFormat->nSamplesPerSec);
  }
  WAVEFORMATEXTENSIBLE quad = makeQuadFloatFormat(static_cast<DWORD>(streamRate));
  REFERENCE_TIME duration = static_cast<REFERENCE_TIME>((10000000.0 * static_cast<double>(bufferFrames)) / static_cast<double>(streamRate));
  if (duration < 30000) duration = 30000; // 3 ms floor

  const DWORD sharedFlags = AUDCLNT_STREAMFLAGS_EVENTCALLBACK | AUDCLNT_STREAMFLAGS_AUTOCONVERTPCM | AUDCLNT_STREAMFLAGS_SRC_DEFAULT_QUALITY;
  std::string modeUsed = "shared";
  std::string note;
  int outChannels = 4;
  bool haveClient = false;

  auto tryExclusive = [&]() -> bool {
    HRESULT ex = client->Initialize(AUDCLNT_SHAREMODE_EXCLUSIVE, AUDCLNT_STREAMFLAGS_EVENTCALLBACK, duration, duration, reinterpret_cast<WAVEFORMATEX*>(&quad), nullptr);
    if (SUCCEEDED(ex)) {
      modeUsed = "exclusive";
      outChannels = 4;
      haveClient = true;
      return true;
    }
    return false;
  };

  auto reactivate = [&]() -> bool {
    // A failed Initialize should not be reused; ask Windows for a fresh client.
    ComPtr<IAudioClient> fresh;
    HRESULT ar = device->Activate(__uuidof(IAudioClient), CLSCTX_ALL, nullptr, reinterpret_cast<void**>(fresh.GetAddressOf()));
    if (FAILED(ar) || !fresh) return false;
    client = fresh;
    return true;
  };

  auto tryShared = [&]() -> bool {
    // Shared mode can only reach more than two channels when the Windows mix
    // format itself exposes at least four channels. AUTOCONVERTPCM on a 2-channel
    // endpoint would fold channels 3/4 away, so refuse that and let Studio fall
    // back to the stereo path with the plain channel shortage message.
    if (mixChannels < 4) return false;
    // Prefer the exact Windows mix format when it is float at the stream rate:
    // channels are written positionally (1/2 master, 3/4 cue, any extra silent),
    // so cue cannot be re-matrixed to the wrong speaker pair.
    if (mixFormat && mixRate == streamRate && isFloat32Format(mixFormat)) {
      HRESULT sh = client->Initialize(AUDCLNT_SHAREMODE_SHARED, AUDCLNT_STREAMFLAGS_EVENTCALLBACK, duration, 0, mixFormat, nullptr);
      if (SUCCEEDED(sh)) {
        modeUsed = "shared";
        outChannels = mixChannels;
        haveClient = true;
        return true;
      }
      if (!reactivate()) return false;
    }
    // Otherwise let Windows convert our 4-channel float stream to its mix format.
    HRESULT sh = client->Initialize(AUDCLNT_SHAREMODE_SHARED, sharedFlags, duration, 0, reinterpret_cast<WAVEFORMATEX*>(&quad), nullptr);
    if (SUCCEEDED(sh)) {
      modeUsed = "shared";
      outChannels = 4;
      haveClient = true;
      return true;
    }
    return false;
  };

  if (wantExclusive) {
    if (!tryExclusive()) {
      if (reactivate() && tryShared()) {
        note = "WASAPI exclusive was not allowed by the device; using WASAPI shared mode (the endpoint exposes four channels).";
      }
    }
  } else {
    tryShared();
  }

  if (!haveClient) {
    std::string detail;
    if (mixFormat) {
      detail = "Windows mix format: " + std::to_string(mixChannels) + " channel" + (mixChannels == 1 ? "" : "s") +
        " at " + std::to_string(mixRate) + " Hz. ";
    }
    std::string message = deviceName + " could not open four channels (master 1/2, cue 3/4) with WASAPI " + requestedMode + ". " + detail;
    if (wantExclusive) {
      message += "WASAPI exclusive 4-channel output was refused and shared mode does not expose four channels. Install the Pioneer driver so Windows exposes 4 channels (or keep WASAPI shared mode with the fixed driver).";
    } else {
      message += "The shared endpoint does not expose four channels. Install the Pioneer driver so Windows exposes channels 3/4, or set WASAPI mode to Exclusive if the driver allows 4-channel exclusive output, then press Refresh.";
    }
    emitError("format", message);
    if (mixFormat) CoTaskMemFree(mixFormat);
    return 4;
  }
  if (mixFormat) {
    CoTaskMemFree(mixFormat);
    mixFormat = nullptr;
  }

  HANDLE audioEvent = CreateEventW(nullptr, FALSE, FALSE, nullptr);
  if (!audioEvent) {
    emitError("event", "Could not create the WASAPI audio event.");
    return 5;
  }
  hr = client->SetEventHandle(audioEvent);
  if (FAILED(hr)) {
    CloseHandle(audioEvent);
    emitError("event", "Could not attach the WASAPI audio event (" + hresultText(hr) + ").");
    return 5;
  }
  UINT32 bufferFrameCount = 0;
  hr = client->GetBufferSize(&bufferFrameCount);
  if (FAILED(hr) || bufferFrameCount == 0) {
    CloseHandle(audioEvent);
    emitError("buffer", "Could not read the WASAPI buffer size (" + hresultText(hr) + ").");
    return 5;
  }

  ComPtr<IAudioRenderClient> render;
  hr = client->GetService(IID_PPV_ARGS(&render));
  if (FAILED(hr) || !render) {
    CloseHandle(audioEvent);
    emitError("render", "Could not open the WASAPI audio output stream (" + hresultText(hr) + ").");
    return 5;
  }

  // Start with one silent buffer so the device never repeats old audio.
  {
    BYTE* initial = nullptr;
    if (SUCCEEDED(render->GetBuffer(bufferFrameCount, &initial)) && initial) {
      std::memset(initial, 0, static_cast<size_t>(bufferFrameCount) * static_cast<size_t>(outChannels) * sizeof(float));
      render->ReleaseBuffer(bufferFrameCount, AUDCLNT_BUFFERFLAGS_SILENT);
    }
  }

  hr = client->Start();
  if (FAILED(hr)) {
    CloseHandle(audioEvent);
    emitError("start", "Could not start WASAPI playback on " + deviceName + " (" + hresultText(hr) + ").");
    return 6;
  }

  // Roughly 400 ms of frames; older frames drop so latency cannot grow.
  auto ring = std::make_shared<FrameRing>(19200);
  _setmode(_fileno(stdin), _O_BINARY);
  std::thread reader([ring]() {
    std::vector<float> chunk(4 * 1024, 0.0f);
    for (;;) {
      const size_t got = std::fread(chunk.data(), sizeof(float), chunk.size(), stdin);
      if (got >= 4) {
        const size_t frames = got / 4;
        ring->push(chunk.data(), frames);
      }
      if (got < chunk.size()) {
        if (std::feof(stdin) || std::ferror(stdin)) break;
      }
    }
    g_inputClosed.store(true);
  });
  reader.detach();

  const std::string ready = "{\"type\":\"ready\",\"deviceId\":\"" + jsonEscape(deviceId) +
    "\",\"deviceName\":\"" + jsonEscape(deviceName) +
    "\",\"mode\":\"" + modeUsed +
    "\",\"requestedMode\":\"" + jsonEscape(requestedMode) +
    "\",\"rate\":" + std::to_string(streamRate) +
    ",\"channels\":" + std::to_string(outChannels) +
    ",\"bufferFrames\":" + std::to_string(bufferFrameCount) +
    ",\"note\":\"" + jsonEscape(note) + "\"}";
  emitLine(ready);

  DWORD taskIndex = 0;
  HANDLE avrt = AvSetMmThreadCharacteristicsW(L"Pro Audio", &taskIndex);

  std::string deviceError;
  while (!g_inputClosed.load()) {
    const DWORD wait = WaitForSingleObject(audioEvent, 250);
    if (g_inputClosed.load()) break;
    if (wait == WAIT_TIMEOUT) continue;
    if (wait != WAIT_OBJECT_0) break;

    UINT32 padding = 0;
    hr = client->GetCurrentPadding(&padding);
    if (FAILED(hr)) {
      if (hr == AUDCLNT_E_DEVICE_INVALIDATED) deviceError = "The controller audio device was disconnected. Studio switched back to the laptop output.";
      else deviceError = "WASAPI output stopped (" + hresultText(hr) + ").";
      break;
    }
    const UINT32 available = bufferFrameCount > padding ? bufferFrameCount - padding : 0;
    if (available == 0) continue;

    BYTE* data = nullptr;
    hr = render->GetBuffer(available, &data);
    if (FAILED(hr)) {
      if (hr == AUDCLNT_E_DEVICE_INVALIDATED) deviceError = "The controller audio device was disconnected. Studio switched back to the laptop output.";
      else deviceError = "Could not write to the WASAPI output (" + hresultText(hr) + ").";
      break;
    }
    fillOutputBuffer(reinterpret_cast<float*>(data), available, outChannels, map, *ring);
    hr = render->ReleaseBuffer(available, 0);
    if (FAILED(hr)) {
      if (hr == AUDCLNT_E_DEVICE_INVALIDATED) deviceError = "The controller audio device was disconnected. Studio switched back to the laptop output.";
      else deviceError = "Could not hand audio to WASAPI (" + hresultText(hr) + ").";
      break;
    }
  }

  if (avrt) AvRevertMmThreadCharacteristics(avrt);
  client->Stop();
  CloseHandle(audioEvent);
  if (!deviceError.empty()) {
    emitError("disconnected", deviceError);
    return 7;
  }
  return 0;
}

int wmain(int argc, wchar_t** argv) {
  std::setvbuf(stdout, nullptr, _IONBF, 0);
  std::string mode = "shared";
  std::string device;
  std::string master = "0,1";
  std::string cue = "2,3";
  int bufferFrames = 512;
  int streamRate = 48000;
  bool doList = false;
  for (int i = 1; i < argc; i += 1) {
    const std::wstring arg = argv[i] ? argv[i] : L"";
    const std::string argUtf8 = toUtf8(arg.c_str());
    auto next = [&]() -> std::string {
      if (i + 1 >= argc) return std::string();
      i += 1;
      return toUtf8(argv[i]);
    };
    if (arg == L"--list") doList = true;
    else if (arg == L"--version") {
      emitLine("{\"type\":\"version\",\"version\":\"1.0.0\",\"backend\":\"wasapi\",\"channels\":4}");
      return 0;
    } else if (arg == L"--device") device = next();
    else if (arg == L"--mode") mode = next();
    else if (arg == L"--master") master = next();
    else if (arg == L"--cue") cue = next();
    else if (arg == L"--buffer") bufferFrames = std::atoi(next().c_str());
    else if (arg == L"--rate") streamRate = std::atoi(next().c_str());
    (void)argUtf8;
  }

  HRESULT com = CoInitializeEx(nullptr, COINIT_MULTITHREADED);
  const bool comOk = SUCCEEDED(com);
  int code = 2;
  if (doList) {
    code = runList();
  } else {
    if (mode != "exclusive" && mode != "shared") {
      emitError("args", "WASAPI mode must be shared or exclusive.");
      code = 2;
    } else {
      code = runPlayback(device, mode, master, cue, bufferFrames, streamRate);
    }
  }
  if (comOk) CoUninitialize();
  return code;
}
