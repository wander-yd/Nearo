// The room's own code, which comes from the site: people, animals and furniture then look here as they do
// there, without a new program. It runs inside the web part like any page and can't reach the computer.
// The copy inside the program is for the first start, and for when the one from the site doesn't work.
#pragma once
#include <map>

enum { SAID_ROOM = SAID_CLAIM + 2 }; // to `ears`: another room is waiting in roomFile(), with its hash
static wstring roomHash;              // of the one from the site; empty: the copy inside
static wstring roomWaiting;           // to be shown at the next quiet moment
static std::map<wstring, std::string> roomFiles; // only while the web part is open
static ULONGLONG roomAsked = 0;       // when its page was opened, until it says that it works

static wstring roomFile() { return folder + L"\\room.json"; }
static wstring roomName() { return roomHash.empty() ? ROOM_INSIDE : roomHash; } // in the names of stored pictures
static bool goodHash(const wstring &hash) { return hash.size() == 12 && hash.find_first_not_of(L"0123456789abcdef") == wstring::npos; }
// Reads one from the site; `into` may be left out to only check it. Returns its hash, or nothing.
static wstring readRoom(const std::string &text, std::map<wstring, std::string> *into) {
  try {
    JsonObject all = nullptr;
    if (!JsonObject::TryParse(wide(text), all) || numberIn(all, L"needs") > BUILD) return L"";
    JsonObject parts = partOf(all, L"files");
    wstring hash = textIn(all, L"hash");
    if (!parts || !goodHash(hash) || !parts.HasKey(L"/index.html") || !parts.HasKey(L"/desk.js")) return L"";
    if (into) for (auto one : parts) (*into)[wstring(one.Key())] = utf8(textIn(parts, one.Key().c_str()));
    return hash;
  } catch (...) { return L""; }
}
static void useRoom(const wstring &hash) { roomHash = hash; keep(L"room", hash); }
static void loadRoom() {
  roomFiles.clear();
  if (roomHash.empty()) return;
  if (readRoom(readFile(roomFile()), &roomFiles) != roomHash) { roomFiles.clear(); useRoom(L""); }
}
