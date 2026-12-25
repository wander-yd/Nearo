// Nearo's own music and surroundings, played by the program itself, so that no page has to be open and
// power saving stays light. What to play is what was chosen in Nearo on this computer: its page hands that
// over through the server, which keeps nothing. Each sound is read by a thread of its own, a second ahead;
// one more thread adds them up for the speakers. With nothing to play neither is there.
#pragma once
#include <mfapi.h>
#include <mfidl.h>
#include <mfreadwrite.h>
#include <mmdeviceapi.h>
#include <audioclient.h>

enum { SAID_SONG = SAID_MEDIA + 1 }; // to `ears`: the name of the song or station that plays now, or w is 1: the music can't be played
enum { MUSIC, AROUND };              // the two halves, each with its own pause and volume
static const int RATE = 44100;
static const double SPARE = .3;      // seconds before the repeating part of a loop, as in public/sounds.js

struct Sound {
  int part;
  wstring song;                    // a file of Nearo's, or jam:list/number, or radio:address
  double loop = 0, gap = 0;        // seconds of the repeating part, or between one time and the next
  std::atomic<float> level{ 1 };
  std::atomic<bool> stop{ false }, over{ false };
  float now = 0;                   // how loud it is while it fades; the mixer's own
  std::mutex door;
  std::vector<float> ready;        // left and right in turn; guarded by door
  size_t used = 0;                 // how much of it was heard; guarded by door
};
struct Wanted { wstring song; double loop, gap; float level; };
static Wanted handedMusic;           // no song: nothing was chosen yet
static std::vector<Wanted> handedAround;
static bool soundOn[2] = {}, soundRests[2] = {};
static std::atomic<int> soundVolume[2] = { 70, 70 };
static wstring songNow;              // to show, for a song that isn't Nearo's own
static wstring heardFile;            // for trying it without speakers: what would be heard goes into this file
static std::mutex soundsDoor;
static std::vector<std::shared_ptr<Sound>> soundsNow; // guarded by soundsDoor
static HANDLE soundsChanged;

// ---- one sound
static bool goodName(const wstring &name) { return !name.empty() && name.size() < 60 && name.find_first_not_of(L"abcdefghijklmnopqrstuvwxyz0123456789-") == wstring::npos; }
static std::string soundBytes(const wstring &name) { // from the site once, then from this computer
  if (!goodName(name)) return "";
  wstring kept = folder + L"\\sounds\\" + name + L".mp3";
  std::string bytes = readFile(kept);
  if (!bytes.empty()) return bytes;
  if (!fetchFile(L"/sounds/" + name + L".mp3", bytes, 20 << 20)) return "";
  CreateDirectoryW((folder + L"\\sounds").c_str(), nullptr);
  writeFile(kept, bytes);
  return bytes;
}
static ComPtr<IMFSourceReader> readerOf(IMFByteStream *bytes, const wstring &address) {
  ComPtr<IMFSourceReader> reader;
  ComPtr<IMFMediaType> kind;
  const DWORD sound = (DWORD)MF_SOURCE_READER_FIRST_AUDIO_STREAM;
  if (FAILED(bytes ? MFCreateSourceReaderFromByteStream(bytes, nullptr, &reader) : MFCreateSourceReaderFromURL(address.c_str(), nullptr, &reader))) return nullptr;
  MFCreateMediaType(&kind);
  kind->SetGUID(MF_MT_MAJOR_TYPE, MFMediaType_Audio);
  kind->SetGUID(MF_MT_SUBTYPE, MFAudioFormat_PCM);
  kind->SetUINT32(MF_MT_AUDIO_BITS_PER_SAMPLE, 16);
  reader->SetStreamSelection((DWORD)MF_SOURCE_READER_ALL_STREAMS, FALSE);
  reader->SetStreamSelection(sound, TRUE);
  return SUCCEEDED(reader->SetCurrentMediaType(sound, nullptr, kind.Get())) ? reader : nullptr;
}
// Waits while a second is ready, and says whether it may go on.
static bool roomFor(Sound &one) {
  while (!one.stop) {
    { std::lock_guard<std::mutex> in(one.door); if (one.ready.size() - one.used < RATE * 2) return true; }
    Sleep(60);
  }
  return false;
}
// Reads all of it. skip and most are in frames, most 0: to the end. Returns whether there was anything.
static bool readThrough(Sound &one, IMFSourceReader *reader, long long skip, long long most) {
  const DWORD sound = (DWORD)MF_SOURCE_READER_FIRST_AUDIO_STREAM;
  long long done = 0;
  double at = 0; // for songs with another rate than ours
  bool some = false;
  UINT32 rate = 0, channels = 0;
  while (roomFor(one)) {
    DWORD flags = 0;
    ComPtr<IMFSample> sample;
    if (FAILED(reader->ReadSample(sound, 0, nullptr, &flags, nullptr, &sample)) || flags & MF_SOURCE_READERF_ERROR) return some;
    if (!rate || flags & MF_SOURCE_READERF_CURRENTMEDIATYPECHANGED) {
      ComPtr<IMFMediaType> kind;
      if (FAILED(reader->GetCurrentMediaType(sound, &kind))) return some;
      kind->GetUINT32(MF_MT_AUDIO_SAMPLES_PER_SECOND, &rate);
      kind->GetUINT32(MF_MT_AUDIO_NUM_CHANNELS, &channels);
      if (!rate || !channels) return some;
    }
    if (sample) {
      ComPtr<IMFMediaBuffer> buffer;
      BYTE *data = nullptr;
      DWORD length = 0;
      if (FAILED(sample->ConvertToContiguousBuffer(&buffer)) || FAILED(buffer->Lock(&data, nullptr, &length))) return some;
      const short *in = (const short *)data;
      const long long frames = length / 2 / channels;
      std::lock_guard<std::mutex> hold(one.door);
      if (one.used > RATE) { one.ready.erase(one.ready.begin(), one.ready.begin() + one.used); one.used = 0; }
      for (; at < frames; at += double(rate) / RATE) {
        const short *frame = in + (long long)at * channels;
        if (skip) { skip--; continue; }
        if (most && done >= most) break;
        one.ready.push_back(frame[0] / 32768.f);
        one.ready.push_back(frame[channels > 1] / 32768.f);
        done++;
        some = true;
      }
      at = std::max(0., at - frames);
      buffer->Unlock();
      if (most && done >= most) return some;
    }
    if (flags & MF_SOURCE_READERF_ENDOFSTREAM) return some;
  }
  return some;
}
static void waitFor(Sound &one, double seconds) { for (ULONGLONG from = GetTickCount64(); !one.stop && GetTickCount64() - from < seconds * 1000;) Sleep(50); }
struct Tune { wstring id, name, address; };
static std::vector<Tune> tunesOf(const wstring &list) {
  std::vector<Tune> all;
  JsonObject got = nullptr;
  Reply reply = call(L"GET", L"/api/tunes/" + list, L"");
  if (reply.status != 200 || !JsonObject::TryParse(reply.text, got)) return all;
  for (auto one : got.GetNamedArray(L"songs")) {
    JsonObject song = one.GetObject();
    wstring address = textIn(song, L"audio");
    if (address.starts_with(L"https://")) all.push_back({ textIn(song, L"id"), textIn(song, L"name") + L" · " + textIn(song, L"artist"), address });
  }
  return all;
}
static void readSound(std::shared_ptr<Sound> kept) {
  Sound &one = *kept;
  winrt::init_apartment();
  MFStartup(MF_VERSION, MFSTARTUP_LITE);
  try {
    if (one.song.starts_with(L"radio:")) {
      wstring address = one.song.substr(6);
      size_t from = address.find(L"//") + 2;
      tell(SAID_SONG, 0, address.substr(from, address.find_first_of(L"/:", from) - from));
      for (int misses = 0; !one.stop && misses < 5; misses++) {
        if (auto reader = readerOf(nullptr, address)) if (readThrough(one, reader.Get(), 0, 0)) misses = 0;
        waitFor(one, 2); // the connection was lost
      }
    } else if (one.song.starts_with(L"jam:")) {
      size_t slash = one.song.rfind(L'/');
      auto all = tunesOf(one.song.substr(4, slash - 4));
      size_t at = 0;
      for (size_t i = 0; i < all.size(); i++) if (all[i].id == one.song.substr(slash + 1)) at = i;
      for (size_t misses = 0; !one.stop && misses < std::min<size_t>(all.size(), 5); at = (at + 1) % all.size()) {
        auto reader = readerOf(nullptr, all[at].address);
        if (reader) tell(SAID_SONG, 0, all[at].name);
        misses = reader && readThrough(one, reader.Get(), 0, 0) ? 0 : misses + 1;
      }
    } else {
      std::string bytes;
      for (int tries = 0; !one.stop && (bytes = soundBytes(one.song)).empty() && tries < 20; tries++) waitFor(one, 15);
      while (!one.stop && !bytes.empty()) {
        ComPtr<IStream> stream;
        ComPtr<IMFByteStream> file;
        ComPtr<IMFAttributes> about;
        stream.Attach(SHCreateMemStream((const BYTE *)bytes.data(), (UINT)bytes.size()));
        if (!stream || FAILED(MFCreateMFByteStreamOnStream(stream.Get(), &file))) break;
        if (SUCCEEDED(file.As(&about))) about->SetString(MF_BYTESTREAM_CONTENT_TYPE, L"audio/mpeg");
        auto reader = readerOf(file.Get(), L"");
        if (!reader || !readThrough(one, reader.Get(), one.loop ? std::llround(SPARE * RATE) : 0, std::llround(one.loop * RATE))) break;
        if (!one.loop) waitFor(one, 1 + one.gap); // the last second is still to be heard
      }
    }
  } catch (...) {} // a list that isn't one
  if (one.part == MUSIC && !one.stop) tell(SAID_SONG, 1);
  one.over = true;
  MFShutdown();
}

// ---- all of them together
static void mix(float *to, UINT32 frames) { // the mixer's thread
  std::fill(to, to + frames * 2, 0.f);
  std::vector<std::shared_ptr<Sound>> all;
  { std::lock_guard<std::mutex> in(soundsDoor); all = soundsNow; }
  static float volume[2] = {};
  const float step = 1.f / (RATE * .5f); // half a second from silent to loud
  float before[2] = { volume[0], volume[1] };
  for (int part = 0; part < 2; part++) volume[part] += std::clamp(soundVolume[part] / 100.f - volume[part], -.08f, .08f);
  for (auto &one : all) {
    float wanted = one->stop ? 0 : one->level.load();
    std::lock_guard<std::mutex> in(one->door);
    for (UINT32 i = 0; i < frames && one->used + 1 < one->ready.size(); i++) {
      one->now += std::clamp(wanted - one->now, -step, step);
      float loud = one->now * (before[one->part] + (volume[one->part] - before[one->part]) * i / frames);
      to[i * 2] += one->ready[one->used++] * loud;
      to[i * 2 + 1] += one->ready[one->used++] * loud;
    }
  }
  for (UINT32 i = 0; i < frames * 2; i++) to[i] = std::clamp(to[i], -1.f, 1.f);
  std::lock_guard<std::mutex> in(soundsDoor);
  std::erase_if(soundsNow, [](auto &one) {
    std::lock_guard<std::mutex> hold(one->door);
    bool empty = one->used + 1 >= one->ready.size();
    return one->stop ? one->now <= 0 || empty : one->over && empty;
  });
}
static bool anySound() { std::lock_guard<std::mutex> in(soundsDoor); return !soundsNow.empty(); }
static void playInto(const wstring &path) {
  HANDLE file = CreateFileW(path.c_str(), FILE_APPEND_DATA, FILE_SHARE_READ, nullptr, OPEN_ALWAYS, 0, nullptr);
  std::vector<float> part(RATE / 10 * 2);
  std::vector<short> out(part.size());
  while (anySound() && !leaving) {
    mix(part.data(), RATE / 10);
    for (size_t i = 0; i < part.size(); i++) out[i] = (short)(part[i] * 32767);
    DWORD written;
    WriteFile(file, out.data(), (DWORD)out.size() * 2, &written, nullptr);
    Sleep(100);
  }
  CloseHandle(file);
}
// Until there is nothing more to play, or the speakers are others.
static bool playAloud() {
  ComPtr<IMMDeviceEnumerator> all;
  ComPtr<IMMDevice> speakers;
  ComPtr<IAudioClient> client;
  ComPtr<IAudioRenderClient> out;
  UINT32 size = 0;
  WAVEFORMATEX kind = { WAVE_FORMAT_IEEE_FLOAT, 2, RATE, RATE * 8, 8, 32, 0 };
  auto nameOf = [](IMMDevice *one) { LPWSTR id = nullptr; wstring name; if (SUCCEEDED(one->GetId(&id))) { name = id; CoTaskMemFree(id); } return name; };
  if (FAILED(CoCreateInstance(__uuidof(MMDeviceEnumerator), nullptr, CLSCTX_ALL, IID_PPV_ARGS(&all))) || FAILED(all->GetDefaultAudioEndpoint(eRender, eMultimedia, &speakers))
    || FAILED(speakers->Activate(__uuidof(IAudioClient), CLSCTX_ALL, nullptr, (void **)client.GetAddressOf()))
    || FAILED(client->Initialize(AUDCLNT_SHAREMODE_SHARED, AUDCLNT_STREAMFLAGS_AUTOCONVERTPCM | AUDCLNT_STREAMFLAGS_SRC_DEFAULT_QUALITY, 2000000, 0, &kind, nullptr)) // 0.2 seconds
    || FAILED(client->GetBufferSize(&size)) || FAILED(client->GetService(IID_PPV_ARGS(&out)))) return false;
  wstring id = nameOf(speakers.Get());
  bool started = false;
  for (ULONGLONG looked = GetTickCount64(); anySound() && !leaving; Sleep(50)) {
    UINT32 waiting = 0;
    BYTE *part = nullptr;
    if (FAILED(client->GetCurrentPadding(&waiting))) return true; // unplugged
    if (UINT32 frames = size - waiting) {
      if (FAILED(out->GetBuffer(frames, &part))) return true;
      mix((float *)part, frames);
      out->ReleaseBuffer(frames, 0);
    }
    if (!started) { client->Start(); started = true; }
    if (GetTickCount64() - looked < 2000) continue;
    looked = GetTickCount64();
    ComPtr<IMMDevice> other;
    if (SUCCEEDED(all->GetDefaultAudioEndpoint(eRender, eMultimedia, &other)) && nameOf(other.Get()) != id) break; // headphones, for example
  }
  if (!anySound()) Sleep(200);
  client->Stop();
  return true;
}
static void keepSounding() {
  winrt::init_apartment();
  while (!leaving) {
    if (!anySound()) { WaitForSingleObject(soundsChanged, INFINITE); continue; }
    if (!heardFile.empty()) playInto(heardFile);
    else if (!playAloud()) Sleep(3000); // no speakers now
  }
}

// ---- what should be heard, on the window's thread
static void syncSounds() {
  std::vector<std::pair<int, const Wanted *>> wanted;
  if (soundOn[MUSIC] && !soundRests[MUSIC] && !handedMusic.song.empty()) wanted.push_back({ MUSIC, &handedMusic });
  if (soundOn[AROUND] && !soundRests[AROUND]) for (auto &one : handedAround) wanted.push_back({ AROUND, &one });
  std::vector<std::shared_ptr<Sound>> fresh;
  {
    std::lock_guard<std::mutex> in(soundsDoor);
    for (auto &one : soundsNow) {
      if (one->stop) continue;
      auto same = std::find_if(wanted.begin(), wanted.end(), [&](auto &want) { return want.first == one->part && want.second->song == one->song; });
      if (same == wanted.end()) { one->stop = true; continue; }
      one->level = same->second->level;
      wanted.erase(same);
    }
    for (auto &[part, want] : wanted) {
      auto one = std::make_shared<Sound>();
      one->part = part; one->song = want->song; one->loop = want->loop; one->gap = want->gap; one->level = want->level;
      soundsNow.push_back(one);
      fresh.push_back(one);
    }
  }
  if (!soundOn[MUSIC]) songNow.clear();
  for (auto &one : fresh) std::thread(readSound, one).detach();
  if (!fresh.empty()) SetEvent(soundsChanged);
}
static bool sendTook(int part) { return send(part == MUSIC ? L"{\"sounds\":{\"took\":\"music\"}}" : L"{\"sounds\":{\"took\":\"room\"}}"); }
static bool restHeard = false; // somebody started it again during a break
static void pressSound(int part) {
  if (soundOn[part] && soundRests[part]) { restHeard = true; soundRests[part] = false; }
  else soundOn[part] = !soundOn[part];
  if (soundOn[part]) sendTook(part); // an open page stops its own
  syncSounds();
}
static void restSounds() { // every second: the music stops for a break; without any, the surroundings do
  bool now = restNow();
  if (!now) restHeard = false;
  bool music = now && !restHeard && soundOn[MUSIC], around = now && !restHeard && !soundOn[MUSIC] && soundOn[AROUND];
  if (music == soundRests[MUSIC] && around == soundRests[AROUND]) return;
  soundRests[MUSIC] = music; soundRests[AROUND] = around;
  syncSounds();
}
static void useHanded(const JsonObject &from) {
  auto one = [](const JsonObject &from) { return Wanted{ textIn(from, L"song"), std::clamp(numberIn(from, L"loop"), 0., 600.), std::clamp(numberIn(from, L"gap"), 0., 60.), (float)std::clamp(from.HasKey(L"level") ? numberIn(from, L"level") : 1., 0., 1.5) }; };
  if (JsonObject music = partOf(from, L"music")) handedMusic = one(music);
  if (from.HasKey(L"room") && from.Lookup(L"room").ValueType() == JsonValueType::Array) {
    handedAround.clear();
    for (auto each : from.GetNamedArray(L"room")) if (each.ValueType() == JsonValueType::Object) handedAround.push_back(one(each.GetObject()));
  }
}
static wstring handedFile() { return folder + L"\\sounds.json"; }
static void readSounds() { // what was handed over last, or what someone hears who never chose anything
  JsonObject all = nullptr;
  handedMusic = { L"lofi-b", 28.23528, 0, 1 };
  handedAround = { { L"fire-soft", 56, 0, .98f } };
  soundVolume[MUSIC] = std::clamp(readNumber(L"music", 70), 0, 100);
  soundVolume[AROUND] = std::clamp(readNumber(L"around", 70), 0, 100);
  heardFile = readText(L"heard", L"");
  try { if (JsonObject::TryParse(wide(readFile(handedFile())), all)) useHanded(all); } catch (...) {}
}
static void hearHanded(const JsonObject &from) { // from the page on this computer
  useHanded(from);
  writeFile(handedFile(), utf8(wstring(from.Stringify())));
  JsonObject plays = partOf(from, L"playing"); // one place at a time
  if (plays && yesIn(plays, L"music")) soundOn[MUSIC] = false;
  if (plays && yesIn(plays, L"room")) soundOn[AROUND] = false;
  syncSounds();
}
