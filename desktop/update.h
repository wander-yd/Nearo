// Keeps the program up to date by itself. The site has /app/desktop.json, which names the newest build,
// and /app/desktop.exe. A new one is only used when it is signed with our key (see README.md), so
// nobody who gets hold of the site can put another program on this computer.
#pragma once
#include <bcrypt.h>
#ifndef UPDATE_KEY // the public half; the workflow tries updates with a key of its own
#define UPDATE_KEY "65961e3b829650bf29e40d75bb078bd59af436d96389fde645ab0c509b03ba10ceb65c3af9aaf1dbeb400120e003243835c5c2457fcb62f06b8ec18b088779a8"
#endif

enum { SAID_UPDATE = SAID_CLAIM + 1 }; // to `ears`: a checked new program is waiting in updateFile()
static HANDLE lookNow; // set to look for a new version at once
static bool updateReady = false;
static wstring roomGot; // the newest room that was fetched; used by the thread below once it runs

static wstring updateFile() { return folder + L"\\update.exe"; }
static wstring ownFile() {
  wchar_t path[1024];
  DWORD length = GetModuleFileNameW(nullptr, path, 1024);
  return length && length < 1024 ? path : L"";
}
static std::string unhex(const std::string &text) {
  std::string out;
  for (size_t i = 0; i + 1 < text.size(); i += 2) out += (char)strtol(text.substr(i, 2).c_str(), nullptr, 16);
  return out;
}
static std::string sha256(const std::string &bytes) {
  std::string out(32, 0);
  return BCryptHash(BCRYPT_SHA256_ALG_HANDLE, nullptr, 0, (PUCHAR)bytes.data(), (ULONG)bytes.size(), (PUCHAR)out.data(), 32) == 0 ? out : "";
}
static bool signedByUs(const std::string &text, const std::string &signature) {
  std::string key = unhex(UPDATE_KEY), hash = sha256(text);
  if (key.size() != 64 || hash.size() != 32 || signature.size() != 64) return false;
  BCRYPT_ECCKEY_BLOB head = { BCRYPT_ECDSA_PUBLIC_P256_MAGIC, 32 };
  std::string blob((char *)&head, sizeof head);
  blob += key;
  BCRYPT_KEY_HANDLE handle = nullptr;
  if (BCryptImportKeyPair(BCRYPT_ECDSA_P256_ALG_HANDLE, nullptr, BCRYPT_ECCPUBLIC_BLOB, &handle, (PUCHAR)blob.data(), (ULONG)blob.size(), 0)) return false;
  NTSTATUS result = BCryptVerifySignature(handle, nullptr, (PUCHAR)hash.data(), 32, (PUCHAR)signature.data(), 64, 0);
  BCryptDestroyKey(handle);
  return result == 0;
}
static bool fetchFile(const wstring &path, std::string &bytes, size_t most) {
  Handle connection, request;
  if (!ask(L"GET", path, L"", "", false, connection, request) || statusOf(request.get()) != 200) return false;
  std::vector<char> part(65536);
  DWORD got = 0;
  bytes.clear();
  for (;;) {
    if (!WinHttpReadData(request.get(), part.data(), (DWORD)part.size(), &got)) return false;
    if (!got) return true;
    if (bytes.size() + got > most) return false;
    bytes.append(part.data(), got);
  }
}
// Runs on a thread of its own: now, after each new connection, and every six hours.
static void keepUpToDate() {
  winrt::init_apartment();
  int seen = BUILD; // the newest one that was fetched, good or not
  WaitForSingleObject(lookNow, 60000);
  while (!leaving) {
    try {
      std::string text, program;
      JsonObject all = nullptr;
      if (fetchFile(L"/app/desktop.json", text, 4096) && JsonObject::TryParse(wide(text), all)) {
        int build = (int)numberIn(all, L"build");
        std::string hash = utf8(textIn(all, L"sha256")), signature = unhex(utf8(textIn(all, L"signature")));
        if (build > seen && signedByUs("nearo-desktop " + std::to_string(build) + " " + hash, signature) && fetchFile(L"/app/desktop.exe", program, 50 << 20)) {
          std::string found = sha256(program);
          if (!found.empty() && found == unhex(hash)) { // else the site is just changing: look again later
            seen = build;
            if (writeFile(updateFile(), program)) tell(SAID_UPDATE, build);
          }
        }
      }
    } catch (...) {}
    try {
      std::string text;
      if (fetchFile(L"/app/room.json?have=" + roomGot, text, 20 << 20)) { // no answer when it is the same one
        wstring hash = readRoom(text, nullptr);
        if (!hash.empty() && writeFile(roomFile(), text)) tell(SAID_ROOM, 0, roomGot = hash);
      }
    } catch (...) {}
    WaitForSingleObject(lookNow, 6 * 3600 * 1000);
    if (!leaving) Sleep(3000);
  }
}
// Puts the new program where this one is and starts it; that one then asks this one to close.
// A running program can't be overwritten, but it can be renamed.
static bool startNew() {
  wstring own = ownFile(), old = own + L".old";
  updateReady = false;
  if (own.empty()) return false;
  DeleteFileW(old.c_str());
  if (!MoveFileExW(own.c_str(), old.c_str(), MOVEFILE_REPLACE_EXISTING)) return false;
  STARTUPINFOW how = { sizeof how };
  PROCESS_INFORMATION made = {};
  wstring line = L"\"" + own + L"\" --updated";
  if (CopyFileW(updateFile().c_str(), own.c_str(), FALSE) && CreateProcessW(own.c_str(), line.data(), nullptr, nullptr, FALSE, 0, nullptr, nullptr, &how, &made)) {
    CloseHandle(made.hThread); CloseHandle(made.hProcess);
    DeleteFileW(updateFile().c_str());
    return true;
  }
  MoveFileExW(old.c_str(), own.c_str(), MOVEFILE_REPLACE_EXISTING); // back to how it was
  return false;
}
static void forgetOld() { DeleteFileW((ownFile() + L".old").c_str()); }
