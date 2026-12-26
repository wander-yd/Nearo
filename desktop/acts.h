// Everything to choose from on the panel: under tabs, as in public/status.js, and what was used last. Nearo's page
// on this computer hands over its own list (handChoices in public/app.js); until then the program keeps count
// by itself. The pictures of you doing each thing are drawn by the room's page, once for every look and room.
#pragma once

struct Act { wstring kind, emoji, words, does; }; // emoji and words only when kind is "custom"; does: the picture that fits
static bool sameAct(const Act &a, const Act &b) { return a.kind == b.kind && (a.kind != L"custom" || (a.emoji == b.emoji && a.words == b.words)); }
static Act plainAct(const wstring &kind) { return { kind, L"", L"", kind }; }
static std::vector<Act> plainActs(std::initializer_list<const wchar_t *> kinds) {
  std::vector<Act> all;
  for (auto kind : kinds) all.push_back(plainAct(kind));
  return all;
}
enum { TAB_RECENT, TAB_WORK, TAB_DAILY, TAB_FUN, TAB_OWN, TABS };
static const std::vector<Act> groupActs[] = {
  plainActs({ L"write", L"laptop", L"code", L"read", L"draw", L"knit", L"clean", L"water" }),
  plainActs({ L"here", L"walk", L"rest", L"nap", L"eat", L"drink", L"cook", L"sleep", L"out" }),
  plainActs({ L"game", L"music", L"guitar", L"gym", L"yoga", L"bath", L"phone" }),
};
static std::vector<Act> recentNow = plainActs({ L"here", L"rest", L"laptop", L"eat", L"phone", L"read", L"game", L"out" });
static std::vector<Act> recentFocus = plainActs({ L"write", L"code", L"read", L"laptop", L"draw", L"music", L"gym", L"yoga" });
static std::vector<Act> ownActs, unsaid; // unsaid: those written here that Nearo's page doesn't have yet, see write.h
static Act nextAct; // for the next focus; no kind: as in the last one
static bool fitsFocus(const wstring &kind) { return kind != L"here" && kind != L"rest" && kind != L"phone" && kind != L"sleep" && kind != L"out"; }

static wstring ownText(const Act &one) { return L"{\"emoji\":" + inQuotes(one.emoji) + L",\"words\":" + inQuotes(one.words) + (one.does.empty() ? L"" : L",\"does\":" + inQuotes(one.does)) + L"}"; }
static wstring actText(const Act &one) { return L"{\"act\":" + inQuotes(one.kind) + L",\"own\":" + (one.kind == L"custom" ? ownText(one) : L"null") + L"}"; }
static Act actFrom(const JsonObject &from) {
  Act one = plainAct(textIn(from, L"act"));
  if (one.kind == L"custom") {
    JsonObject own = partOf(from, L"own");
    if (!own) return Act();
    one = { one.kind, textIn(own, L"emoji"), textIn(own, L"words"), textIn(own, L"does") };
    for (auto &mine : ownActs) if (sameAct(one, mine)) one.does = mine.does;
  } else if (!*statusNamed(one.kind).kind) return Act(); // newer than this program
  return one;
}
static wstring choicesFile() { return folder + L"\\choices.json"; }
static void useChoices(const JsonObject &from) {
  auto each = [&](const wchar_t *name, auto &&use) {
    if (from.HasKey(name) && from.Lookup(name).ValueType() == JsonValueType::Array) for (auto one : from.GetNamedArray(name)) use(one);
  };
  std::vector<Act> own, now, focus;
  auto written = [&](const wchar_t *name, std::vector<Act> &into) {
    each(name, [&](auto &one) { if (one.ValueType() == JsonValueType::Object) into.push_back({ L"custom", textIn(one.GetObject(), L"emoji"), textIn(one.GetObject(), L"words"), textIn(one.GetObject(), L"does") }); });
  };
  written(L"own", own);
  written(L"unsaid", unsaid); // only in our own file
  ownActs = own;
  each(L"now", [&](auto &one) { if (one.ValueType() == JsonValueType::String && *statusNamed(wstring(one.GetString())).kind) now.push_back(plainAct(wstring(one.GetString()))); });
  each(L"focus", [&](auto &one) { if (one.ValueType() == JsonValueType::Object) if (Act act = actFrom(one.GetObject()); !act.kind.empty()) focus.push_back(act); });
  if (!now.empty()) recentNow = now;
  if (!focus.empty()) recentFocus = focus;
  if (JsonObject next = partOf(from, L"next")) nextAct = actFrom(next);
}
static void keepChoices() {
  wstring now, focus, own, still;
  for (auto &one : recentNow) now += (now.empty() ? L"" : L",") + inQuotes(one.kind);
  for (auto &one : recentFocus) focus += (focus.empty() ? L"" : L",") + actText(one);
  for (auto &one : ownActs) own += (own.empty() ? L"" : L",") + ownText(one);
  for (auto &one : unsaid) still += (still.empty() ? L"" : L",") + ownText(one);
  writeFile(choicesFile(), utf8(L"{\"now\":[" + now + L"],\"focus\":[" + focus + L"],\"own\":[" + own + L"],\"unsaid\":[" + still + L"]" + (nextAct.kind.empty() ? L"" : L",\"next\":" + actText(nextAct)) + L"}"));
}
static void readChoices() {
  JsonObject all = nullptr;
  try { if (JsonObject::TryParse(wide(readFile(choicesFile())), all)) useChoices(all); } catch (...) {}
}

static void actDuring(const Act &one) { // what you do in the focus
  const bool own = one.kind == L"custom";
  me.act = one.kind; me.ownEmoji = own ? one.emoji : L""; me.ownWords = own ? one.words : L"";
  me.own = own ? ownText({ one.kind, one.emoji, one.words, L"" }) : L"";
}
static Act actNow() { // what you do; during a break nothing
  const Timer timer = timerOf(me);
  if (timer == FOCUSING) return { me.act.empty() ? L"write" : me.act, me.ownEmoji, me.ownWords, L"" };
  return timer == IDLE ? Act{ me.status, me.emoji, me.words, L"" } : Act();
}
// What was used last comes first, but nothing moves while it is among those shown anyway. The page does the same.
static void noteUsed() { // whichever device it was chosen on
  static Act before;
  static bool known = false;
  const Act now = actNow();
  if (now.kind.empty() || (known && sameAct(before, now))) return;
  const bool first = !std::exchange(known, true);
  before = now;
  if (first && ownActs.empty() && !me.emoji.empty()) ownActs.push_back({ L"custom", me.emoji, me.words, L"" });
  if (first || !*statusNamed(now.kind == L"custom" ? L"here" : now.kind).kind) return;
  bool changed = false;
  auto remember = [&](std::vector<Act> &list, size_t most) {
    if (std::any_of(list.begin(), list.end(), [&](const Act &one) { return sameAct(one, now); })) return;
    Act one = now;
    if (one.does.empty()) one.does = one.kind == L"custom" ? L"" : one.kind;
    list.insert(list.begin(), one);
    if (list.size() > most) list.resize(most);
    changed = true;
  };
  if (now.kind == L"custom") remember(ownActs, 15);
  if (timerOf(me) == FOCUSING) remember(recentFocus, 8);
  else if (now.kind != L"custom") remember(recentNow, 8);
  if (changed) keepChoices();
}
static std::vector<Act> actsUnder(int tab, bool focus) {
  if (tab == TAB_RECENT) return focus ? recentFocus : recentNow;
  if (tab == TAB_OWN) return ownActs;
  std::vector<Act> all;
  for (auto &one : groupActs[tab - 1]) if (!focus || fitsFocus(one.kind)) all.push_back(one);
  return all;
}

// ---- the pictures: one strip of 80 by 80 each. The file begins with a line: for which look and room, and the names.
static const int TILE = 80;
static wstring tilesKept, tilesAsked; // for which the file is, and for which one is being drawn
static bool forTiles = false;         // the painter draws them, not the room
static std::vector<wstring> tileNames; // only while the panel is open, like the pixels
static std::vector<DWORD> tilePixels;
static wstring tilesFile() { return folder + L"\\acts"; }
static wstring tilesKey() {
  ULONGLONG n = 14695981039346656037ULL;
  for (wchar_t c : (me.look.empty() ? std::to_wstring(seat) : me.look) + roomName()) { n ^= c; n *= 1099511628211ULL; }
  wchar_t text[24];
  swprintf_s(text, L"%016llx", n);
  return text;
}
static bool storeTiles(const wstring &text) { // "tiles <names> <the strip as base64>"
  size_t from = text.find(L' ') + 1, to = text.find(L' ', from);
  DWORD length = 0;
  if (tilesAsked.empty() || to == wstring::npos || text.find_first_not_of(L"abcdefghijklmnopqrstuvwxyz,", from) != to || !CryptStringToBinaryW(text.c_str() + to + 1, 0, CRYPT_STRING_BASE64, nullptr, &length, nullptr, nullptr)) return false;
  std::string bytes(length, 0);
  CryptStringToBinaryW(text.c_str() + to + 1, 0, CRYPT_STRING_BASE64, (BYTE *)bytes.data(), &length, nullptr, nullptr);
  if (!writeFile(tilesFile(), utf8(tilesAsked + L" " + text.substr(from, to - from)) + "\n" + bytes)) return false;
  tilesKept = tilesAsked;
  return true;
}
static void readTiles(bool pictures) {
  std::string all = readFile(tilesFile());
  size_t space = all.find(' '), line = all.find('\n');
  tileNames.clear();
  std::vector<DWORD>().swap(tilePixels);
  if (space == std::string::npos || line == std::string::npos || space > line) return;
  tilesKept = wide(all.substr(0, space));
  if (!pictures) return;
  ComPtr<IWICImagingFactory> factory;
  ComPtr<IStream> stream;
  ComPtr<IWICBitmapDecoder> decoder;
  ComPtr<IWICBitmapFrameDecode> frame;
  ComPtr<IWICBitmapSource> pixels;
  UINT w = 0, h = 0;
  stream.Attach(SHCreateMemStream((const BYTE *)all.data() + line + 1, (UINT)(all.size() - line - 1)));
  if (!stream || FAILED(CoCreateInstance(CLSID_WICImagingFactory, nullptr, CLSCTX_INPROC_SERVER, IID_PPV_ARGS(&factory)))
    || FAILED(factory->CreateDecoderFromStream(stream.Get(), nullptr, WICDecodeMetadataCacheOnDemand, &decoder)) || FAILED(decoder->GetFrame(0, &frame))
    || FAILED(WICConvertBitmapSource(GUID_WICPixelFormat32bppPBGRA, frame.Get(), &pixels)) || FAILED(pixels->GetSize(&w, &h))) return;
  std::vector<wstring> names;
  const wstring listed = wide(all.substr(space + 1, line - space - 1)) + L",";
  for (size_t at = 0, next; (next = listed.find(L',', at)) != wstring::npos; at = next + 1) names.push_back(listed.substr(at, next - at));
  std::vector<DWORD> dots((size_t)w * h);
  if (h != TILE || w != names.size() * TILE || FAILED(pixels->CopyPixels(nullptr, w * 4, w * h * 4, (BYTE *)dots.data()))) return;
  tileNames.swap(names);
  tilePixels.swap(dots);
}
