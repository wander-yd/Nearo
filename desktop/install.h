// Like any other program: it keeps itself in the user's own programs folder, is found in the Start menu
// and in search, can be removed in Windows' settings, and opens for nearo: links from the page.
#pragma once
#include <shobjidl.h>

static wstring knownFolder(REFKNOWNFOLDERID which) {
  PWSTR path = nullptr;
  wstring out;
  if (SUCCEEDED(SHGetKnownFolderPath(which, KF_FLAG_CREATE, nullptr, &path))) out = path;
  CoTaskMemFree(path);
  return out;
}
static wstring homeFolder() { return knownFolder(FOLDERID_UserProgramFiles) + L"\\Nearo"; }
static wstring homeFile() { return homeFolder() + L"\\Nearo.exe"; }
static wstring shortcutFile() { return knownFolder(FOLDERID_Programs) + L"\\Nearo.lnk"; }
static bool atHome() { return !_wcsicmp(ownFile().c_str(), homeFile().c_str()); }
static const wchar_t *RUN = L"Software\\Microsoft\\Windows\\CurrentVersion\\Run", *LINKS = L"Software\\Classes\\nearo", *REMOVE = L"Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\Nearo";
static void note(const wchar_t *key, const wchar_t *name, const wstring &value) { RegSetKeyValueW(HKEY_CURRENT_USER, key, name, REG_SZ, value.c_str(), (DWORD)(value.size() + 1) * sizeof(wchar_t)); }

static bool startsWithWindows() { return RegGetValueW(HKEY_CURRENT_USER, RUN, L"Nearo", RRF_RT_REG_SZ, nullptr, nullptr, nullptr) == ERROR_SUCCESS; }
static void startWithWindows(bool on) {
  if (on) note(RUN, L"Nearo", L"\"" + ownFile() + L"\"");
  else RegDeleteKeyValueW(HKEY_CURRENT_USER, RUN, L"Nearo");
}
static bool run(const wstring &line) {
  STARTUPINFOW how = { sizeof how };
  PROCESS_INFORMATION made = {};
  wstring copy = line;
  if (!CreateProcessW(nullptr, copy.data(), nullptr, nullptr, FALSE, CREATE_NO_WINDOW, nullptr, nullptr, &how, &made)) return false;
  CloseHandle(made.hThread); CloseHandle(made.hProcess);
  return true;
}
// Started from anywhere else, such as Downloads: puts itself in its place and goes on from there.
// Returns true when that one was started. stay=1 in the settings is for trying a version.
static bool moveIn(const wstring &line) {
  if (atHome() || readNumber(L"stay", 0)) return false;
  wstring home = homeFile(), old = home + L".old";
  bool there = GetFileAttributesW(home.c_str()) != INVALID_FILE_ATTRIBUTES;
  if (!there || readNumber(L"home", 0) < BUILD) {
    CreateDirectoryW(homeFolder().c_str(), nullptr);
    if (there) { DeleteFileW(old.c_str()); if (!MoveFileExW(home.c_str(), old.c_str(), MOVEFILE_REPLACE_EXISTING)) return false; }
    if (!CopyFileW(ownFile().c_str(), home.c_str(), FALSE)) { if (there) MoveFileExW(old.c_str(), home.c_str(), MOVEFILE_REPLACE_EXISTING); return false; }
  }
  return run(L"\"" + home + L"\" " + line);
}
// Once for every version. True the first time ever.
static bool settleIn() {
  int before = readNumber(L"home", 0);
  if (!atHome() || before == BUILD) return false;
  wstring own = ownFile(), quoted = L"\"" + own + L"\"";
  ComPtr<IShellLinkW> link;
  ComPtr<IPersistFile> file;
  if (SUCCEEDED(CoCreateInstance(CLSID_ShellLink, nullptr, CLSCTX_INPROC_SERVER, IID_PPV_ARGS(&link)))) {
    link->SetPath(own.c_str());
    link->SetWorkingDirectory(homeFolder().c_str());
    if (SUCCEEDED(link.As(&file))) file->Save(shortcutFile().c_str(), TRUE);
  }
  note(LINKS, nullptr, L"URL:Nearo");
  note(LINKS, L"URL Protocol", L"");
  note((wstring(LINKS) + L"\\shell\\open\\command").c_str(), nullptr, quoted + L" \"%1\"");
  note(REMOVE, L"DisplayName", L"Nearo");
  note(REMOVE, L"DisplayIcon", own);
  note(REMOVE, L"DisplayVersion", VERSION);
  note(REMOVE, L"Publisher", L"Nearo");
  note(REMOVE, L"UninstallString", quoted + L" --remove");
  DWORD yes = 1;
  for (auto name : { L"NoModify", L"NoRepair" }) RegSetKeyValueW(HKEY_CURRENT_USER, REMOVE, name, REG_DWORD, &yes, sizeof yes);
  keep(L"home", BUILD);
  return !before;
}
// From Windows' settings. The account and everything in it stay on the site.
static void removeAll() {
  if (!atHome() || MessageBoxW(nullptr, T(L"要從這台電腦移除 Nearo 嗎？"), L"Nearo", MB_OKCANCEL | MB_TOPMOST | MB_SETFOREGROUND) != IDOK) return;
  if (HWND other = FindWindowW(L"NearoDesk", nullptr)) PostMessageW(other, WM_CLOSE, 0, 0);
  Sleep(3000);
  startWithWindows(false);
  RegDeleteTreeW(HKEY_CURRENT_USER, LINKS);
  RegDeleteTreeW(HKEY_CURRENT_USER, REMOVE);
  DeleteFileW(shortcutFile().c_str());
  // Its own two folders; a program can't delete itself while it runs.
  run(L"cmd.exe /d /c ping -n 3 127.0.0.1 >nul & rd /s /q \"" + folder + L"\" & rd /s /q \"" + homeFolder() + L"\"");
}

// Nearo itself, in a window of its own: the browser it is signed in to, without tabs. Closing the browser's
// other windows leaves it open. Other browsers can't do that, so there it is an ordinary tab.
static const wchar_t *BROWSERS[] = { L"chrome.exe", L"msedge.exe", L"brave.exe", L"vivaldi.exe" };
static BOOL CALLBACK findSite(HWND hwnd, LPARAM found) {
  wchar_t kind[40], title[300];
  // Many other programs are made of the same parts (Claude, Obsidian, Discord), and their titles can say Nearo too.
  if (!IsWindowVisible(hwnd) || GetWindowLongPtrW(hwnd, GWL_EXSTYLE) & WS_EX_TOPMOST || !GetClassNameW(hwnd, kind, 40) || wcscmp(kind, L"Chrome_WidgetWin_1")) return TRUE;
  wstring name(title, GetWindowTextW(hwnd, title, 300));
  if (name.find(L"Nearo") == wstring::npos) return TRUE;
  for (auto browser : { L"Google Chrome", L"Edge", L"Brave", L"Vivaldi" }) if (name.find(browser) != wstring::npos) return TRUE; // a tab
  DWORD id = 0, length = 1024;
  wchar_t program[1024] = L"";
  GetWindowThreadProcessId(hwnd, &id);
  if (HANDLE process = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, FALSE, id)) { QueryFullProcessImageNameW(process, 0, program, &length); CloseHandle(process); }
  for (auto one : BROWSERS) if (!_wcsicmp(PathFindFileNameW(program), one)) { *(HWND *)found = hwnd; return FALSE; }
  return TRUE;
}
static void openSite() {
  HWND already = nullptr;
  EnumWindows(findSite, (LPARAM)&already);
  AllowSetForegroundWindow(ASFW_ANY); // or the browser would open behind the window in use
  if (already) { if (IsIconic(already)) ShowWindow(already, SW_RESTORE); SetForegroundWindow(already); return; }
  wchar_t browser[1024] = L"";
  DWORD length = 1024;
  if (SUCCEEDED(AssocQueryStringW(ASSOCF_NONE, ASSOCSTR_EXECUTABLE, L"https", L"open", browser, &length))) {
    const wchar_t *name = PathFindFileNameW(browser);
    for (auto one : BROWSERS)
      if (!_wcsicmp(name, one) && run(L"\"" + wstring(browser) + L"\" --app=" + server + L"/")) return;
  }
  ShellExecuteW(nullptr, L"open", server.c_str(), nullptr, nullptr, SW_SHOWNORMAL);
}
