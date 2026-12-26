// The connection to Nearo: signing in with the 8 digits, and one WebSocket that says what both of you do.
// A thread of its own does the waiting; everything else here runs on the window's thread.
#pragma once
#include <winhttp.h>
#include <dpapi.h>
#include <atomic>
#include <mutex>
#include <thread>
#include <winrt/base.h>
#include <winrt/Windows.Foundation.Collections.h>
#include <winrt/Windows.Data.Json.h>
using winrt::Windows::Data::Json::JsonObject;
using winrt::Windows::Data::Json::JsonValue;
using winrt::Windows::Data::Json::JsonValueType;

static const long long BREAK = 5 * 60000;
static wstring server = L"https://nearo-app.onrender.com";

static std::string utf8(const wstring &text) {
  std::string out(WideCharToMultiByte(CP_UTF8, 0, text.data(), (int)text.size(), nullptr, 0, nullptr, nullptr), 0);
  WideCharToMultiByte(CP_UTF8, 0, text.data(), (int)text.size(), out.data(), (int)out.size(), nullptr, nullptr);
  return out;
}
static wstring wide(const std::string &text) {
  wstring out(MultiByteToWideChar(CP_UTF8, 0, text.data(), (int)text.size(), nullptr, 0), 0);
  MultiByteToWideChar(CP_UTF8, 0, text.data(), (int)text.size(), out.data(), (int)out.size());
  return out;
}
static std::string readFile(const wstring &path) {
  std::string text;
  HANDLE file = CreateFileW(path.c_str(), GENERIC_READ, FILE_SHARE_READ, nullptr, OPEN_EXISTING, 0, nullptr);
  if (file == INVALID_HANDLE_VALUE) return text;
  char part[4096];
  DWORD got = 0;
  while (ReadFile(file, part, sizeof part, &got, nullptr) && got) text.append(part, got);
  CloseHandle(file);
  return text;
}
static bool writeFile(const wstring &path, const std::string &text) {
  HANDLE file = CreateFileW(path.c_str(), GENERIC_WRITE, 0, nullptr, CREATE_ALWAYS, 0, nullptr);
  if (file == INVALID_HANDLE_VALUE) return false;
  DWORD written = 0;
  BOOL whole = WriteFile(file, text.data(), (DWORD)text.size(), &written, nullptr) && written == text.size();
  CloseHandle(file);
  if (!whole) DeleteFileW(path.c_str());
  return whole;
}

// ---- the token this computer got when it signed in, readable only by this Windows user
static wstring tokenFile() { return folder + L"\\account"; }
static wstring readToken() {
  std::string kept = readFile(tokenFile());
  DATA_BLOB in = { (DWORD)kept.size(), (BYTE *)kept.data() }, out = {};
  if (kept.empty() || !CryptUnprotectData(&in, nullptr, nullptr, nullptr, nullptr, CRYPTPROTECT_UI_FORBIDDEN, &out)) return L"";
  wstring token = wide(std::string((char *)out.pbData, out.cbData));
  LocalFree(out.pbData);
  return token;
}
static bool keepToken(const wstring &token) {
  std::string plainText = utf8(token);
  DATA_BLOB in = { (DWORD)plainText.size(), (BYTE *)plainText.data() }, out = {};
  if (!CryptProtectData(&in, L"Nearo", nullptr, nullptr, nullptr, CRYPTPROTECT_UI_FORBIDDEN, &out)) return false;
  bool done = writeFile(tokenFile(), std::string((char *)out.pbData, out.cbData));
  LocalFree(out.pbData);
  return done;
}

// ---- requests
struct Closer { void operator()(void *handle) const { if (handle) WinHttpCloseHandle(handle); } };
using Handle = std::unique_ptr<void, Closer>;
struct Reply { int status = 0; wstring text; };

static HINTERNET session() {
  static HINTERNET one = [] {
    HINTERNET made = WinHttpOpen(L"NearoDesk", WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY, nullptr, nullptr, 0);
    WinHttpSetTimeouts(made, 15000, 15000, 30000, 70000); // the server may need a minute to wake up
    return made;
  }();
  return one;
}
static bool ask(const wchar_t *method, const wstring &path, const wstring &headers, const std::string &body, bool socket, Handle &connection, Handle &request) {
  URL_COMPONENTS parts = { sizeof parts };
  wchar_t host[256];
  parts.lpszHostName = host; parts.dwHostNameLength = 256;
  if (!WinHttpCrackUrl(server.c_str(), 0, 0, &parts)) return false;
  bool safe = parts.nScheme == INTERNET_SCHEME_HTTPS;
  if (!safe && wcscmp(host, L"localhost")) return false; // the token never travels in the open
  connection.reset(WinHttpConnect(session(), host, parts.nPort, 0));
  if (!connection) return false;
  request.reset(WinHttpOpenRequest(connection.get(), method, path.c_str(), nullptr, WINHTTP_NO_REFERER, WINHTTP_DEFAULT_ACCEPT_TYPES, safe ? WINHTTP_FLAG_SECURE : 0));
  if (!request) return false;
  if (socket) {
    WinHttpSetOption(request.get(), WINHTTP_OPTION_UPGRADE_TO_WEB_SOCKET, nullptr, 0);
    DWORD never = 0; // hours may pass without news; a dead connection is found by the keep-alive below
    WinHttpSetOption(request.get(), WINHTTP_OPTION_RECEIVE_TIMEOUT, &never, sizeof never);
  }
  return WinHttpSendRequest(request.get(), headers.c_str(), (DWORD)-1, body.empty() ? nullptr : (void *)body.data(), (DWORD)body.size(), (DWORD)body.size(), 0)
    && WinHttpReceiveResponse(request.get(), nullptr);
}
static int statusOf(HINTERNET request) {
  DWORD status = 0, length = sizeof status;
  WinHttpQueryHeaders(request, WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER, nullptr, &status, &length, nullptr);
  return (int)status;
}
static Reply call(const wchar_t *method, const wstring &path, const wstring &token, const std::string &body = "") {
  Handle connection, request;
  wstring headers = L"Content-Type: application/json\r\n";
  if (!token.empty()) headers += L"Authorization: Bearer " + token + L"\r\n";
  Reply reply;
  if (!ask(method, path, headers, body, false, connection, request)) return reply;
  std::string text;
  char part[4096];
  DWORD got = 0;
  while (WinHttpReadData(request.get(), part, sizeof part, &got) && got) text.append(part, got);
  reply.status = statusOf(request.get());
  reply.text = wide(text);
  return reply;
}

// ---- reading what came, never failing on something unexpected
static wstring textIn(const JsonObject &from, const wchar_t *name) { return from.HasKey(name) && from.Lookup(name).ValueType() == JsonValueType::String ? wstring(from.GetNamedString(name)) : L""; }
static double numberIn(const JsonObject &from, const wchar_t *name) { return from.HasKey(name) && from.Lookup(name).ValueType() == JsonValueType::Number ? from.GetNamedNumber(name) : 0; }
static bool yesIn(const JsonObject &from, const wchar_t *name) { return from.HasKey(name) && from.Lookup(name).ValueType() == JsonValueType::Boolean && from.GetNamedBoolean(name); }
static JsonObject partOf(const JsonObject &from, const wchar_t *name) { return from.HasKey(name) && from.Lookup(name).ValueType() == JsonValueType::Object ? from.GetNamedObject(name) : nullptr; }
static wstring inQuotes(const wstring &text) { return wstring(JsonValue::CreateStringValue(text).Stringify()); }

// ---- the thread
enum { SAID_ME = WM_APP + 10, SAID_NEWS, SAID_LINK, SAID_CLAIM }; // to `ears`; l is a new wstring the receiver deletes
enum Link { SIGNED_OUT, CONNECTING, ONLINE, ELSEWHERE };
static HWND ears; // a window nobody sees, which stays when the other windows change
static std::mutex door;
static HINTERNET socketNow = nullptr;  // guarded by door
static wstring tokenNow;               // guarded by door
static HANDLE wake;                    // the token changed, or it is worth trying at once
static std::atomic<bool> leaving{ false };

static void tell(UINT what, WPARAM w, const wstring &text = L"") {
  wstring *copy = new wstring(text);
  if (!PostMessageW(ears, what, w, (LPARAM)copy)) delete copy;
}
static wstring selfId() { // which device this is
  wstring id = readText(L"id", L"");
  if (id.size() == 32) return id;
  GUID a;
  CoCreateGuid(&a);
  wchar_t made[33];
  swprintf_s(made, L"%08lx%04x%04x%02x%02x%02x%02x%02x%02x%02x%02x", a.Data1, a.Data2, a.Data3, a.Data4[0], a.Data4[1], a.Data4[2], a.Data4[3], a.Data4[4], a.Data4[5], a.Data4[6], a.Data4[7]);
  keep(L"id", made);
  return made;
}
// One visit: who am I, then the room until it closes. Returns why it ended: a close code, 401, or 0.
static int visit(const wstring &token, const wstring &id) {
  Reply me = call(L"GET", L"/api/me", token);
  if (me.status == 401) return 401;
  if (me.status != 200) return 0;
  JsonObject all = nullptr;
  wstring home;
  if (JsonObject::TryParse(me.text, all)) if (JsonObject pairing = partOf(all, L"pairing")) home = textIn(pairing, L"home");
  if (home.empty()) return 0;
  tell(SAID_ME, 0, me.text);
  Handle connection, request;
  if (!ask(L"GET", L"/r/" + home + L"?desk=1&id=" + id, L"Sec-WebSocket-Protocol: nearo, " + token + L"\r\n", "", true, connection, request)) return 0;
  if (statusOf(request.get()) != 101) return 0;
  HINTERNET socket = WinHttpWebSocketCompleteUpgrade(request.get(), 0);
  if (!socket) return 0;
  DWORD often = 20000;
  WinHttpSetOption(socket, WINHTTP_OPTION_WEB_SOCKET_KEEPALIVE_INTERVAL, &often, sizeof often);
  { std::lock_guard<std::mutex> in(door); if (tokenNow != token) { WinHttpCloseHandle(socket); return 0; } socketNow = socket; }
  tell(SAID_LINK, ONLINE);
  std::string whole;
  int why = 0;
  for (;;) {
    char part[4096];
    DWORD got = 0;
    WINHTTP_WEB_SOCKET_BUFFER_TYPE kind;
    if (WinHttpWebSocketReceive(socket, part, sizeof part, &got, &kind) != NO_ERROR) break;
    if (kind == WINHTTP_WEB_SOCKET_CLOSE_BUFFER_TYPE) {
      USHORT code = 0;
      DWORD length = 0;
      BYTE reason[123];
      WinHttpWebSocketQueryCloseStatus(socket, &code, reason, sizeof reason, &length);
      why = code;
      break;
    }
    whole.append(part, got);
    if (kind == WINHTTP_WEB_SOCKET_UTF8_MESSAGE_BUFFER_TYPE) { tell(SAID_NEWS, 0, wide(whole)); whole.clear(); }
  }
  std::lock_guard<std::mutex> in(door);
  if (socketNow) { WinHttpCloseHandle(socketNow); socketNow = nullptr; } // else hangUp closed it
  return why;
}
static void keepLinked(wstring id) {
  winrt::init_apartment();
  DWORD pause = 1000;
  while (!leaving) {
    wstring token;
    { std::lock_guard<std::mutex> in(door); token = tokenNow; }
    if (token.empty()) { tell(SAID_LINK, SIGNED_OUT); WaitForSingleObject(wake, INFINITE); pause = 1000; continue; }
    tell(SAID_LINK, CONNECTING);
    ULONGLONG from = GetTickCount64();
    int why = 0;
    try { why = visit(token, id); } catch (...) {}
    if (leaving) return;
    if (why == 401) { // removed from the account
      { std::lock_guard<std::mutex> in(door); if (tokenNow == token) tokenNow.clear(); }
      DeleteFileW(tokenFile().c_str());
      continue;
    }
    if (why == 4004) { tell(SAID_LINK, ELSEWHERE); WaitForSingleObject(wake, INFINITE); pause = 1000; continue; }
    if (GetTickCount64() - from > 60000) pause = 1000;
    tell(SAID_LINK, CONNECTING);
    if (WaitForSingleObject(wake, pause) == WAIT_OBJECT_0) pause = 1000; else pause = std::min<DWORD>(pause * 2, 15000);
  }
}
static void hangUp() { // the thread's own call then ends, and it starts again
  std::lock_guard<std::mutex> in(door);
  if (socketNow) { WinHttpCloseHandle(socketNow); socketNow = nullptr; }
}
static void useToken(const wstring &token) {
  { std::lock_guard<std::mutex> in(door); tokenNow = token; }
  hangUp();
  SetEvent(wake);
}
static bool send(const wstring &text) {
  std::string bytes = utf8(text);
  std::lock_guard<std::mutex> in(door);
  return socketNow && WinHttpWebSocketSend(socketNow, WINHTTP_WEB_SOCKET_UTF8_MESSAGE_BUFFER_TYPE, (void *)bytes.data(), (DWORD)bytes.size()) == NO_ERROR;
}
static void claim(const wstring &digits) { // answers with SAID_CLAIM: the status, and the token when it is 200
  std::thread([digits] {
    winrt::init_apartment();
    wstring token;
    int status = 0;
    try {
      Reply reply = call(L"POST", L"/api/pair/claim", L"", "{\"code\":\"" + utf8(digits) + "\"}");
      JsonObject all = nullptr;
      status = reply.status;
      if (status == 200 && JsonObject::TryParse(reply.text, all)) token = textIn(all, L"token");
    } catch (...) {}
    tell(SAID_CLAIM, status == 200 && token.empty() ? 0 : status, token);
  }).detach();
}

// ---- what both of you are doing
struct Status { const wchar_t *kind, *emoji, *name, *said; };
static const Status statuses[] = { // as in public/status.js and app.js
  { L"here", L"🙂", L"在這裡", L"" },
  { L"walk", L"🚶", L"走走", L"說要走走" },
  { L"rest", L"🛋️", L"休息", L"說要去休息" },
  { L"nap", L"💤", L"小睡", L"說要小睡" },
  { L"eat", L"🍜", L"吃東西", L"說要去吃東西" },
  { L"drink", L"☕", L"喝東西", L"說要喝東西" },
  { L"cook", L"🍲", L"煮飯", L"說要去煮飯" },
  { L"sleep", L"🌙", L"去睡覺", L"說要去睡覺" },
  { L"out", L"🧳", L"出門", L"說要出門" },
  { L"write", L"📖", L"寫字", L"說要寫字" },
  { L"laptop", L"💻", L"用電腦", L"說要用電腦" },
  { L"code", L"⌨️", L"寫程式", L"說要寫程式" },
  { L"read", L"📚", L"看書", L"說要看書" },
  { L"draw", L"🎨", L"畫畫", L"說要畫畫" },
  { L"knit", L"🧶", L"織毛線", L"說要織毛線" },
  { L"clean", L"🧹", L"打掃", L"說要打掃" },
  { L"water", L"🪴", L"澆花", L"說要澆花" },
  { L"game", L"🎮", L"打遊戲", L"說要打遊戲" },
  { L"music", L"🎧", L"聽音樂", L"說要聽音樂" },
  { L"guitar", L"🎸", L"彈吉他", L"說要彈吉他" },
  { L"gym", L"💪", L"健身", L"說要去健身" },
  { L"yoga", L"🧘", L"瑜伽", L"說要做瑜伽" },
  { L"bath", L"🛁", L"泡澡", L"說要泡澡" },
  { L"phone", L"📱", L"玩手機", L"說要玩手機" },
};
struct Person {
  long long end = 0, up = 0, rest = BREAK, from = 0; // as in public/turns.js: up is when a focus without a set length began, from when one with a set length did
  wstring status = L"here", emoji, words, name, look, pet; // emoji and words: their own status; look and pet: as JSON, or empty
  wstring act, own, ownEmoji, ownWords; // what they do during a focus, as in public/status.js; own: as JSON, or empty
  bool away = false, online = false, later = true;
};
static Person me, mate;
static wstring decor; // how the home is furnished, as JSON, or empty
static wstring weather = L"clear", daylight = L"auto"; // as chosen in Nearo, see public/air.js
static bool mateHere = false, matePresent = false, pageOpen = false, firstNews = true, unsent = false;
static bool mateLeft = false; // they said what they were off to do, in `mate`
static long long leftAt = 0, clockOff = 0;
static int seat = 0, heldWaves = 0, heldHearts = 0;
static Link linked = CONNECTING;

static long long nowMs() {
  FILETIME t;
  GetSystemTimeAsFileTime(&t);
  return (long long)(((ULONGLONG)t.dwHighDateTime << 32 | t.dwLowDateTime) / 10000 - 11644473600000ULL);
}
enum Timer { IDLE, FOCUSING, RESTING };
static Timer timerOf(const Person &who) { long long now = nowMs(); return !who.end ? IDLE : who.end > now ? FOCUSING : now - who.end < who.rest ? RESTING : IDLE; }
static long long restAfter(long long ms) { return (ms <= 25 * 60000 ? 5 : ms <= 50 * 60000 ? 8 : 10) * 60000LL; }
static const Status &statusNamed(const wstring &kind) {
  for (auto &one : statuses) if (kind == one.kind) return one;
  static const Status newer = { L"", L"💬", L"", L"" }; // one that this program doesn't have yet
  return newer;
}
static wstring clockText(long long ms) {
  long long seconds = std::max(0LL, (ms + 999) / 1000);
  wchar_t text[16];
  swprintf_s(text, L"%02lld:%02lld", seconds / 60, seconds % 60);
  return text;
}
static wstring actEmoji(const Person &who) { return who.act == L"custom" ? who.ownEmoji : who.act.empty() ? L"🍅" : statusNamed(who.act).emoji; }
static wstring doing(const Person &who, bool withTime = true) {
  long long now = nowMs();
  switch (timerOf(who)) {
    case FOCUSING: return (who.away ? L"📱 " + wstring(T(L"離開了頁面")) : actEmoji(who) + L" " + T(L"專注中") + (who.act == L"custom" && !who.ownWords.empty() ? L" · " + who.ownWords : L"")) + (!withTime ? L"" : !who.up ? L" " + clockText(who.end - now) : &who == &me ? L" " + clockText(now - who.up) : L""); // the friend's minutes are theirs
    case RESTING: return wstring(L"☕ ") + T(L"休息中") + (withTime ? L" " + clockText(who.end + who.rest - now) : L"");
    default: break;
  }
  if (who.status == L"custom") return who.emoji + (who.words.empty() ? L"" : L" " + who.words);
  const Status &one = statusNamed(who.status);
  return wstring(one.emoji) + (*one.name ? L" " : L"") + T(one.name);
}
static wstring mateName() { return mate.name.empty() ? wstring(T(L"對方")) : mate.name; }

// One seat of the scene, as page/desk.js wants it.
static wstring seatOf(const Person &who) {
  Timer timer = timerOf(who);
  const wchar_t *state = timer == FOCUSING ? (who.away ? L"phone" : L"focus") : timer == RESTING ? L"break" : L"idle";
  wstring text = L"{\"look\":" + (who.look.empty() ? L"null" : who.look) + L",\"state\":\"" + state + L"\"";
  if (timer == IDLE) text += L",\"kind\":" + inQuotes(who.status) + (who.status == L"custom" ? L",\"emoji\":" + inQuotes(who.emoji) : L"");
  if (timer == FOCUSING && !who.act.empty()) text += L",\"act\":" + inQuotes(who.act) + (who.act == L"custom" && !who.own.empty() ? L",\"own\":" + who.own : L"");
  return text + L"}";
}
static bool seatsSwapped = false, seatsShown = false, seatsWaiting = false; // the two sit in each other's place, see chooseSeats in main.cpp; so they do in what is on the screen; not told yet
static wstring sceneNow(const wstring &time) {
  Timer mine = timerOf(me);
  bool asleep = mine == FOCUSING;
  wstring other, plans;
  if (matePresent) other = seatOf(mate);
  else {
    if (mateLeft && (mate.status == L"sleep" || mate.status == L"out")) plans = mate.status;
    other = wstring(L"{\"pet\":true,\"mine\":") + (me.pet.empty() ? L"null" : me.pet) + L",\"asleep\":" + (asleep || plans == L"sleep" ? L"true" : L"false") + L",\"plans\":\"" + plans + L"\"}";
  }
  bool lamp = time != L"day" || mine == FOCUSING || (matePresent && timerOf(mate) == FOCUSING);
  wstring own = seatOf(me);
  const bool mineFirst = (seat == 0) != seatsSwapped;
  return L"{\"time\":\"" + time + L"\",\"lampOn\":" + (lamp ? L"true" : L"false") + L",\"decor\":" + (decor.empty() ? L"null" : decor) + L",\"seats\":[" + (mineFirst ? own : other) + L"," + (mineFirst ? other : own) + L"]}";
}

static void readPerson(const JsonObject &from, Person &who) {
  who.end = (long long)numberIn(from, L"end");
  who.up = (long long)numberIn(from, L"up");
  who.rest = from.HasKey(L"rest") ? (long long)numberIn(from, L"rest") : BREAK;
  who.from = (long long)numberIn(from, L"from");
  who.status = textIn(from, L"status");
  if (JsonObject custom = partOf(from, L"custom")) { who.emoji = textIn(custom, L"emoji"); who.words = textIn(custom, L"words"); }
  if (from.HasKey(L"act")) {
    JsonObject own = partOf(from, L"own");
    who.act = textIn(from, L"act");
    who.own = own ? wstring(own.Stringify()) : L"";
    who.ownEmoji = own ? textIn(own, L"emoji") : L"";
    who.ownWords = own ? textIn(own, L"words") : L"";
  }
  if (from.HasKey(L"name")) who.name = textIn(from, L"name");
  if (from.HasKey(L"look")) { JsonObject look = partOf(from, L"look"); who.look = look ? wstring(look.Stringify()) : L""; }
  if (from.HasKey(L"pet")) { JsonObject pet = partOf(from, L"pet"); who.pet = pet ? wstring(pet.Stringify()) : L""; }
  who.away = yesIn(from, L"away");
  who.online = yesIn(from, L"online");
  if (from.HasKey(L"later")) who.later = yesIn(from, L"later");
}
static void readDecor(const JsonObject &from) { if (JsonObject one = partOf(from, L"decor")) decor = one.Stringify(); }
static void readAir(const JsonObject &from) {
  JsonObject air = partOf(from, L"air");
  if (!air) return;
  const wstring falls = textIn(air, L"weather"), time = textIn(air, L"time");
  weather = falls == L"rain" || falls == L"snow" ? falls : L"clear";
  daylight = time == L"day" || time == L"evening" || time == L"night" ? time : L"auto";
}
static wstring turnOf(const Person &who) { return L"\"end\":" + std::to_wstring(who.end) + L",\"up\":" + std::to_wstring(who.up) + L",\"rest\":" + std::to_wstring(who.rest) + L",\"from\":" + std::to_wstring(who.from); }
static wstring actOf(const Person &who) { return who.act.empty() ? L"" : L",\"act\":" + inQuotes(who.act) + L",\"own\":" + (who.own.empty() ? L"null" : who.own); }
static wstring customOf(const Person &who) { return who.emoji.empty() ? L"null" : L"{\"emoji\":" + inQuotes(who.emoji) + L",\"words\":" + inQuotes(who.words) + L"}"; }

// ---- what you chose is kept, for the next start
static wstring mineFile() { return folder + L"\\me.json"; }
static void keepMine() {
  static wstring kept;
  wstring text = L"{" + turnOf(me) + L",\"status\":" + inQuotes(me.status) + L",\"custom\":" + customOf(me) + actOf(me) + L",\"name\":" + inQuotes(me.name)
    + L",\"look\":" + (me.look.empty() ? L"null" : me.look) + L",\"pet\":" + (me.pet.empty() ? L"null" : me.pet) + L",\"decor\":" + (decor.empty() ? L"null" : decor) + L",\"mate\":" + inQuotes(mate.name) + L",\"air\":{\"weather\":" + inQuotes(weather) + L",\"time\":" + inQuotes(daylight) + L"}}";
  if (text != kept && writeFile(mineFile(), utf8(text))) kept = text;
}
static void backAgain() { if (me.status == L"sleep" || me.status == L"out") me.status = L"here"; } // starting it means you are here
static void readMine() {
  JsonObject kept = nullptr;
  if (JsonObject::TryParse(wide(readFile(mineFile())), kept)) { readPerson(kept, me); mate.name = textIn(kept, L"mate"); readDecor(kept); readAir(kept); }
  if (me.status.empty()) me.status = L"here";
  me.later = true;
  backAgain();
}
static void sendMine() {
  unsent = !send(L"{" + turnOf(me) + L",\"status\":" + inQuotes(me.status) + L",\"custom\":" + (me.status == L"custom" ? customOf(me) : L"null") + actOf(me)
    + L",\"name\":" + inQuotes(me.name) + L",\"look\":" + (me.look.empty() ? L"null" : me.look) + L"}");
  keepMine();
}
