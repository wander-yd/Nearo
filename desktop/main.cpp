// Nearo on the desktop: the room in a window without a frame or background, on top of the others.
// The room itself is a web page (page/) shown by Windows' own WebView2. This program owns the
// window, the mouse and the menu. The messages between the two are listed in page/desk.js.
// Power saving: the page draws the room once from every side, then the web part is closed and
// this program shows those pictures by itself.
#define UNICODE
#define _UNICODE
#define NOMINMAX
#include <windows.h>
#include <windowsx.h>
#include <shellapi.h>
#include <shlobj.h>
#include <shlwapi.h>
#include <psapi.h>
#include <dcomp.h>
#include <wincodec.h>
#include <wincrypt.h>
#include <wrl.h>
#include <algorithm>
#include <cmath>
#include <map>
#include <string>
#include <vector>
#include "WebView2.h"
#include "files.h"
using Microsoft::WRL::Callback;
using Microsoft::WRL::ComPtr;
using std::wstring;

static const wchar_t *VERSION = L"1";
static const wchar_t *SITE = L"https://nearo.desk";
static HWND window;
static ComPtr<IDCompositionDevice> composition;
static ComPtr<IDCompositionTarget> target;
static ComPtr<IDCompositionVisual> visual;
static ComPtr<ICoreWebView2Environment> environment;
static ComPtr<ICoreWebView2Controller> controller;
static ComPtr<ICoreWebView2> web;
static bool plain = false; // the window shows a stored picture, without the web part

// ---- settings, kept in %LOCALAPPDATA%\NearoDesk\settings.ini
static wstring folder, settingsFile;
static wstring look = L"floor", state = L"focus";
static int saver = 0, size = 100, opacity = 100, locked = 0, through = 0, hideFull = 1;
static double angle = 0; // which side of the room is seen, kept for each look
static int placed = 0, right = 0, bottom = 0; // where they dragged it: its bottom right corner

static int readNumber(const wchar_t *key, int otherwise) { return (int)GetPrivateProfileIntW(L"nearo", key, otherwise, settingsFile.c_str()); }
static wstring readText(const wchar_t *key, const wstring &otherwise) {
  wchar_t text[64];
  GetPrivateProfileStringW(L"nearo", key, otherwise.c_str(), text, 64, settingsFile.c_str());
  return text;
}
static void keep(const wchar_t *key, const wstring &value) { WritePrivateProfileStringW(L"nearo", key, value.c_str(), settingsFile.c_str()); }
static void keep(const wchar_t *key, int value) { keep(key, std::to_wstring(value)); }
static void readAngle() {
  wstring text = readText((L"angle-" + look).c_str(), L"");
  angle = text.empty() ? 3.14159265358979 / (look == L"duo" ? 2 : 4) : _wtof(text.c_str());
}
static void readSettings() {
  look = readText(L"look", look);
  state = readText(L"state", state);
  saver = readNumber(L"saver", saver);
  size = std::clamp(readNumber(L"size", size), 30, 400);
  opacity = std::clamp(readNumber(L"opacity", opacity), 20, 100);
  locked = readNumber(L"locked", locked);
  through = readNumber(L"through", through);
  hideFull = readNumber(L"hideFull", hideFull);
  placed = readNumber(L"placed", 0);
  right = readNumber(L"right", 0);
  bottom = readNumber(L"bottom", 0);
  readAngle();
}

// ---- where the window is. The page says how many room pixels it needs; at 100% each is two screen pixels.
static int roomWidth = 232, roomHeight = 226;
static int columns = 0, rows = 0;
static wstring mask; // '1' where something is drawn

static int emptyBelow(int height) { // clear rows under the picture, so its feet stand on the taskbar
  if (!rows) return 0;
  int last = rows - 1;
  while (last > 0 && mask.find(L'1', (size_t)last * columns) >= (size_t)(last + 1) * columns) last--;
  return (rows - 1 - last) * height / rows;
}
static void paint();
static void place() {
  double k = 2.0 * size / 100 * std::max(1.0, std::round(GetDpiForWindow(window) / 96.0 - .01));
  int w = (int)std::lround(roomWidth * k), h = (int)std::lround(roomHeight * k), x, y;
  if (placed) {
    x = right - w; y = bottom - h;
    RECT now = { x, y, x + w, y + h };
    if (!MonitorFromRect(&now, MONITOR_DEFAULTTONULL)) placed = 0; // that screen is gone
  }
  if (!placed) {
    MONITORINFO info = { sizeof info };
    GetMonitorInfoW(MonitorFromPoint({ 0, 0 }, MONITOR_DEFAULTTOPRIMARY), &info);
    x = info.rcWork.right - w - 12;
    y = info.rcWork.bottom - h + emptyBelow(h);
  }
  SetWindowPos(window, HWND_TOPMOST, x, y, w, h, SWP_NOACTIVATE);
  if (controller) controller->put_Bounds({ 0, 0, w, h });
  if (plain) paint();
}
static void rememberPlace() {
  RECT r;
  GetWindowRect(window, &r);
  placed = 1; right = r.right; bottom = r.bottom;
  keep(L"placed", 1); keep(L"right", right); keep(L"bottom", bottom);
}

// ---- the page
static void say(const wstring &text) { if (web) web->PostWebMessageAsString(text.c_str()); }
static void open() {
  wstring url = wstring(SITE) + L"/index.html?look=" + look + L"&state=" + state + L"&saver=" + std::to_wstring(saver)
    + L"&angle=" + std::to_wstring(angle) + L"&opacity=" + std::to_wstring(opacity / 100.0) + L"&v=" + VERSION;
  if (web) web->Navigate(url.c_str());
}

// ---- power saving: 40 pictures of the room on one sheet, 8 across, one for every 9 degrees
static const int ACROSS = 8, DOWN = 5;
static std::vector<BYTE> sheet; // blue, green, red, how solid
static int sheetWidth = 0, sheetHeight = 0;
static wstring shownTime;
static void show();

static wstring timeOfDay() {
  SYSTEMTIME now;
  GetLocalTime(&now);
  return now.wHour >= 7 && now.wHour < 17 ? L"day" : now.wHour >= 17 && now.wHour < 19 ? L"evening" : L"night";
}
static wstring pictureFile(const wstring &time) { return folder + L"\\pictures\\" + VERSION + L"-" + look + L"-" + state + L"-" + time + L".png"; }
static void storePicture(const wstring &text) { // "picture <look> <state> <time> <the file as base64>"
  wchar_t itsLook[16], itsState[16], time[16];
  if (swscanf_s(text.c_str(), L"picture %15s %15s %15s", itsLook, 16, itsState, 16, time, 16) != 3) return;
  if (look != itsLook || state != itsState || !saver) return; // they chose something else meanwhile
  const wchar_t *data = text.c_str() + text.rfind(L' ') + 1;
  DWORD length = 0, written = 0;
  if (!CryptStringToBinaryW(data, 0, CRYPT_STRING_BASE64, nullptr, &length, nullptr, nullptr)) return;
  std::vector<BYTE> bytes(length);
  CryptStringToBinaryW(data, 0, CRYPT_STRING_BASE64, bytes.data(), &length, nullptr, nullptr);
  CreateDirectoryW((folder + L"\\pictures").c_str(), nullptr);
  HANDLE file = CreateFileW(pictureFile(time).c_str(), GENERIC_WRITE, 0, nullptr, CREATE_ALWAYS, 0, nullptr);
  if (file == INVALID_HANDLE_VALUE) return;
  BOOL whole = WriteFile(file, bytes.data(), length, &written, nullptr) && written == length;
  CloseHandle(file);
  if (whole) PostMessageW(window, WM_APP + 1, 0, 0); // not from inside the page's own call
  else DeleteFileW(pictureFile(time).c_str());
}
static bool readPicture(const wstring &path) {
  ComPtr<IWICImagingFactory> factory;
  ComPtr<IWICBitmapDecoder> decoder;
  ComPtr<IWICBitmapFrameDecode> frame;
  ComPtr<IWICBitmapSource> pixels;
  UINT w = 0, h = 0;
  if (FAILED(CoCreateInstance(CLSID_WICImagingFactory, nullptr, CLSCTX_INPROC_SERVER, IID_PPV_ARGS(&factory)))
    || FAILED(factory->CreateDecoderFromFilename(path.c_str(), nullptr, GENERIC_READ, WICDecodeMetadataCacheOnDemand, &decoder))
    || FAILED(decoder->GetFrame(0, &frame)) || FAILED(WICConvertBitmapSource(GUID_WICPixelFormat32bppPBGRA, frame.Get(), &pixels))
    || FAILED(pixels->GetSize(&w, &h))) return false;
  std::vector<BYTE> next((size_t)w * h * 4);
  if (FAILED(pixels->CopyPixels(nullptr, w * 4, (UINT)next.size(), next.data()))) return false;
  sheet.swap(next);
  sheetWidth = (int)w; sheetHeight = (int)h;
  return true;
}
static const BYTE *side() { // the first pixel of the side being looked at
  int n = (int)std::lround((angle - 3.14159265358979 / 4) / (3.14159265358979 / 20)) % (ACROSS * DOWN);
  if (n < 0) n += ACROSS * DOWN;
  return sheet.data() + ((size_t)(n / ACROSS) * roomHeight * sheetWidth + (size_t)(n % ACROSS) * roomWidth) * 4;
}
static void findDrawn() {
  const BYTE *from = side();
  columns = roomWidth; rows = roomHeight;
  mask.assign((size_t)columns * rows, L'0');
  for (int y = 0; y < rows; y++) for (int x = 0; x < columns; x++) if (from[((size_t)y * sheetWidth + x) * 4 + 3] > 40) mask[(size_t)y * columns + x] = L'1';
}
static void paint() {
  RECT r;
  GetWindowRect(window, &r);
  int w = r.right - r.left, h = r.bottom - r.top;
  BITMAPINFO info = {};
  info.bmiHeader = { sizeof info.bmiHeader, w, -h, 1, 32, BI_RGB };
  void *bits = nullptr;
  HDC screen = GetDC(nullptr), memory = CreateCompatibleDC(screen);
  HBITMAP bitmap = CreateDIBSection(screen, &info, DIB_RGB_COLORS, &bits, nullptr, 0);
  if (bitmap) {
    const DWORD *from = (const DWORD *)side();
    DWORD *to = (DWORD *)bits;
    for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) *to++ = from[(size_t)(y * roomHeight / h) * sheetWidth + x * roomWidth / w];
    HGDIOBJ before = SelectObject(memory, bitmap);
    SIZE all = { w, h };
    POINT zero = {};
    BLENDFUNCTION blend = { AC_SRC_OVER, 0, (BYTE)(opacity * 255 / 100), AC_SRC_ALPHA };
    UpdateLayeredWindow(window, screen, nullptr, &all, memory, &zero, 0, &blend, ULW_ALPHA);
    SelectObject(memory, before);
    DeleteObject(bitmap);
  }
  DeleteDC(memory);
  ReleaseDC(nullptr, screen);
}
static void turn(double by) {
  angle += by;
  keep((L"angle-" + look).c_str(), std::to_wstring(angle));
  if (plain) { findDrawn(); paint(); } else say(L"turn " + std::to_wstring(by));
}

static void hear(const wstring &text) {
  if (text.rfind(L"size ", 0) == 0) {
    if (swscanf_s(text.c_str(), L"size %d %d", &roomWidth, &roomHeight) == 2) place();
  } else if (text.rfind(L"mask ", 0) == 0) {
    int w, h;
    size_t bits = text.rfind(L' ') + 1;
    if (swscanf_s(text.c_str(), L"mask %d %d", &w, &h) != 2 || text.size() - bits != (size_t)w * h) return;
    columns = w; rows = h; mask = text.substr(bits);
    if (!placed && GetCapture() != window) place();
  } else if (text.rfind(L"picture ", 0) == 0) storePicture(text);
}

static HRESULT answer(ICoreWebView2WebResourceRequestedEventArgs *args) {
  ComPtr<ICoreWebView2WebResourceRequest> request;
  LPWSTR uri = nullptr;
  args->get_Request(&request);
  request->get_Uri(&uri);
  wstring path = wstring(uri).substr(wcslen(SITE));
  CoTaskMemFree(uri);
  path = path.substr(0, path.find(L'?'));
  ComPtr<ICoreWebView2WebResourceResponse> response;
  for (auto &file : files) if (path == file.name) {
    HRSRC found = FindResourceW(nullptr, MAKEINTRESOURCEW(file.id), RT_RCDATA);
    ComPtr<IStream> stream;
    stream.Attach(SHCreateMemStream((const BYTE *)LockResource(LoadResource(nullptr, found)), SizeofResource(nullptr, found)));
    bool script = path.size() > 3 && path.substr(path.size() - 3) == L".js";
    environment->CreateWebResourceResponse(stream.Get(), 200, L"OK", script ? L"Content-Type: text/javascript; charset=utf-8" : L"Content-Type: text/html; charset=utf-8", &response);
    return args->put_Response(response.Get());
  }
  environment->CreateWebResourceResponse(nullptr, 404, L"Not Found", L"", &response);
  return args->put_Response(response.Get());
}

static void fail(const wchar_t *what, HRESULT code) {
  wchar_t text[300];
  swprintf_s(text, L"%s\n\n(%08lx)", what, (unsigned long)code);
  MessageBoxW(nullptr, text, L"Nearo", MB_ICONWARNING);
  PostQuitMessage(1);
}

static HRESULT begin(HRESULT result, ICoreWebView2CompositionController *made) {
  if (FAILED(result)) { fail(L"打不開小屋的畫面。", result); return result; }
  made->put_RootVisualTarget(visual.Get());
  composition->Commit();
  made->QueryInterface(IID_PPV_ARGS(&controller));
  ComPtr<ICoreWebView2Controller2> second;
  if (SUCCEEDED(controller.As(&second))) second->put_DefaultBackgroundColor({ 0, 0, 0, 0 });
  controller->get_CoreWebView2(&web);
  ComPtr<ICoreWebView2Settings> settings;
  web->get_Settings(&settings);
  settings->put_AreDevToolsEnabled(FALSE);
  settings->put_AreDefaultContextMenusEnabled(FALSE);
  settings->put_IsStatusBarEnabled(FALSE);
  settings->put_IsZoomControlEnabled(FALSE);
  EventRegistrationToken token;
  web->AddWebResourceRequestedFilter((wstring(SITE) + L"/*").c_str(), COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL);
  web->add_WebResourceRequested(Callback<ICoreWebView2WebResourceRequestedEventHandler>(
    [](ICoreWebView2 *, ICoreWebView2WebResourceRequestedEventArgs *args) { return answer(args); }).Get(), &token);
  web->add_WebMessageReceived(Callback<ICoreWebView2WebMessageReceivedEventHandler>(
    [](ICoreWebView2 *, ICoreWebView2WebMessageReceivedEventArgs *args) {
      LPWSTR text = nullptr;
      if (SUCCEEDED(args->TryGetWebMessageAsString(&text))) { hear(text); CoTaskMemFree(text); }
      return S_OK;
    }).Get(), &token);
  web->add_ProcessFailed(Callback<ICoreWebView2ProcessFailedEventHandler>(
    [](ICoreWebView2 *, ICoreWebView2ProcessFailedEventArgs *args) {
      COREWEBVIEW2_PROCESS_FAILED_KIND kind;
      args->get_ProcessFailedKind(&kind);
      if (kind == COREWEBVIEW2_PROCESS_FAILED_KIND_BROWSER_PROCESS_EXITED) PostQuitMessage(1);
      else if (kind == COREWEBVIEW2_PROCESS_FAILED_KIND_RENDER_PROCESS_EXITED) open();
      return S_OK;
    }).Get(), &token);
  place();
  open();
  return S_OK;
}

// ---- how much it uses
static std::vector<DWORD> processes() {
  std::vector<DWORD> ids = { GetCurrentProcessId() };
  ComPtr<ICoreWebView2Environment8> eighth;
  ComPtr<ICoreWebView2ProcessInfoCollection> list;
  if (!environment || FAILED(environment.As(&eighth)) || FAILED(eighth->GetProcessInfos(&list))) return ids;
  UINT count = 0;
  list->get_Count(&count);
  for (UINT i = 0; i < count; i++) {
    ComPtr<ICoreWebView2ProcessInfo> info;
    INT32 id = 0;
    if (SUCCEEDED(list->GetValueAtIndex(i, &info)) && SUCCEEDED(info->get_ProcessId(&id))) ids.push_back((DWORD)id);
  }
  return ids;
}
static double usedMemory = 0; // MB, private to these processes
static double usedTime() { // seconds of processor time so far
  double seconds = 0;
  usedMemory = 0;
  for (DWORD id : processes()) {
    HANDLE process = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION | PROCESS_VM_READ, FALSE, id);
    if (!process) process = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, FALSE, id);
    if (!process) continue;
    PROCESS_MEMORY_COUNTERS_EX memory = { sizeof memory };
    if (GetProcessMemoryInfo(process, (PROCESS_MEMORY_COUNTERS *)&memory, sizeof memory)) usedMemory += memory.PrivateUsage / 1048576.0;
    FILETIME a, b, kernel, user;
    if (GetProcessTimes(process, &a, &b, &kernel, &user))
      seconds += (((ULONGLONG)kernel.dwHighDateTime << 32 | kernel.dwLowDateTime) + ((ULONGLONG)user.dwHighDateTime << 32 | user.dwLowDateTime)) / 1e7;
    CloseHandle(process);
  }
  return seconds;
}
static double sinceTime = 0;
static ULONGLONG since = 0; // counts from the last change of mode or look
static void countAgain() { SetTimer(window, 3, 15000, nullptr); since = 0; }
static void showUse() {
  double now = usedTime(), share = since ? (now - sinceTime) / ((GetTickCount64() - since) / 1000.0 + .001) * 100 / GetActiveProcessorCount(ALL_PROCESSOR_GROUPS) : 0;
  wchar_t text[400];
  if (since) swprintf_s(text, L"模式：%s\n記憶體：%.0f MB\n處理器：平均 %.1f%%（過去 %.0f 分鐘）\n\n換模式後等幾分鐘再看，會比較準。", saver ? L"省電" : L"即時 3D", usedMemory, share, (GetTickCount64() - since) / 60000.0);
  else swprintf_s(text, L"模式：%s\n記憶體：%.0f MB\n\n剛開始，請等一分鐘再看處理器用量。", saver ? L"省電" : L"即時 3D", usedMemory);
  MessageBoxW(nullptr, text, L"Nearo 用量", MB_OK | MB_TOPMOST | MB_SETFOREGROUND);
}

// ---- the menu, on a right click or from the icon next to the clock
struct Choice { const wchar_t *name, *value; };
static const Choice looks[] = { { L"小屋，沒有牆", L"floor" }, { L"整間小屋", L"cabin" }, { L"只有兩個人", L"duo" } };
static const Choice states[] = { { L"一起專注", L"focus" }, { L"一起休息", L"rest" }, { L"你專注，對方吃飯", L"mixed" }, { L"對方離開", L"away" }, { L"閒著，會起來走動", L"free" } };
static const int sizes[] = { 50, 75, 100, 125, 150, 200, 300 }, opacities[] = { 100, 90, 80, 70, 60, 50, 40, 30 };
enum { LOOK = 10, STATE = 20, SCALE = 30, OPACITY = 40, LIVE = 60, SAVER, LOCK, THROUGH, HIDE_FULL, CORNER, USE, QUIT };
static bool menuOpen = false;

static void setSize(int value) { size = std::clamp(value, 30, 400); keep(L"size", size); place(); }
static void setOpacity(int value) {
  opacity = std::clamp(value, 20, 100);
  keep(L"opacity", opacity);
  if (plain) paint(); else say(L"opacity " + std::to_wstring(opacity / 100.0));
}
static void choose(int id) {
  if (id >= LOOK && id < LOOK + 3) { look = looks[id - LOOK].value; keep(L"look", look); rows = 0; readAngle(); show(); countAgain(); }
  else if (id >= STATE && id < STATE + 5) { state = states[id - STATE].value; keep(L"state", state); if (saver) show(); else say(L"state " + state); }
  else if (id >= SCALE && id < SCALE + 7) setSize(sizes[id - SCALE]);
  else if (id >= OPACITY && id < OPACITY + 8) setOpacity(opacities[id - OPACITY]);
  else switch (id) {
    case LIVE: case SAVER: if (saver != (id == SAVER)) { saver = id == SAVER; keep(L"saver", saver); show(); countAgain(); } break;
    case LOCK: locked = !locked; keep(L"locked", locked); break;
    case THROUGH: through = !through; keep(L"through", through); break;
    case HIDE_FULL: hideFull = !hideFull; keep(L"hideFull", hideFull); break;
    case CORNER: placed = 0; keep(L"placed", 0); place(); break;
    case USE: showUse(); break;
    case QUIT: DestroyWindow(window); break;
  }
}
static void showMenu() {
  HMENU menu = CreatePopupMenu(), look_ = CreatePopupMenu(), state_ = CreatePopupMenu(), size_ = CreatePopupMenu(), opacity_ = CreatePopupMenu();
  auto on = [](bool yes) -> UINT { return MF_STRING | (yes ? MF_CHECKED : 0); };
  for (int i = 0; i < 3; i++) AppendMenuW(look_, on(look == looks[i].value), LOOK + i, looks[i].name);
  for (int i = 0; i < 5; i++) AppendMenuW(state_, on(state == states[i].value), STATE + i, states[i].name);
  for (int i = 0; i < 7; i++) AppendMenuW(size_, on(size == sizes[i]), SCALE + i, (std::to_wstring(sizes[i]) + L"%").c_str());
  AppendMenuW(size_, MF_SEPARATOR, 0, nullptr);
  AppendMenuW(size_, MF_STRING | MF_GRAYED, 0, (L"現在 " + std::to_wstring(size) + L"%，也可以按住 Ctrl 滾動").c_str());
  for (int i = 0; i < 8; i++) AppendMenuW(opacity_, on(opacity == opacities[i]), OPACITY + i, opacities[i] == 100 ? L"不透明" : (std::to_wstring(opacities[i]) + L"%").c_str());
  AppendMenuW(opacity_, MF_SEPARATOR, 0, nullptr);
  AppendMenuW(opacity_, MF_STRING | MF_GRAYED, 0, (L"現在 " + std::to_wstring(opacity) + L"%，也可以按住 Alt 滾動").c_str());
  AppendMenuW(menu, MF_POPUP, (UINT_PTR)look_, L"樣子");
  AppendMenuW(menu, MF_POPUP, (UINT_PTR)state_, L"狀態（試用，先是假的）");
  AppendMenuW(menu, MF_POPUP, (UINT_PTR)size_, L"大小");
  AppendMenuW(menu, MF_POPUP, (UINT_PTR)opacity_, L"透明度");
  AppendMenuW(menu, MF_SEPARATOR, 0, nullptr);
  AppendMenuW(menu, on(!saver), LIVE, L"即時 3D");
  AppendMenuW(menu, on(saver), SAVER, L"省電（圖不會動）");
  AppendMenuW(menu, MF_SEPARATOR, 0, nullptr);
  AppendMenuW(menu, on(locked), LOCK, L"固定位置（拖動變成轉動）");
  AppendMenuW(menu, on(through), THROUGH, L"滑鼠完全穿過（從時鐘旁的圖示關）");
  AppendMenuW(menu, on(hideFull), HIDE_FULL, L"全螢幕時藏起來");
  AppendMenuW(menu, MF_STRING, CORNER, L"回到右下角");
  AppendMenuW(menu, MF_SEPARATOR, 0, nullptr);
  AppendMenuW(menu, MF_STRING, USE, L"看用量");
  AppendMenuW(menu, MF_STRING, QUIT, L"關閉");
  POINT at;
  GetCursorPos(&at);
  SetForegroundWindow(window); // or the menu would not close on a click elsewhere
  menuOpen = true;
  int id = TrackPopupMenu(menu, TPM_RETURNCMD | TPM_RIGHTBUTTON, at.x, at.y, 0, window, nullptr);
  menuOpen = false;
  DestroyMenu(menu);
  if (id) choose(id);
}

// ---- the mouse
static bool drawnAt(POINT screen) {
  RECT r;
  GetWindowRect(window, &r);
  if (!PtInRect(&r, screen)) return false;
  if (!rows) return true;
  int column = (screen.x - r.left) * columns / std::max(1L, r.right - r.left), row = (screen.y - r.top) * rows / std::max(1L, r.bottom - r.top);
  return mask[(size_t)row * columns + column] == L'1';
}
static void watchMouse() { // let clicks through wherever nothing is drawn
  if (menuOpen || GetCapture() == window) return;
  POINT at;
  if (!GetCursorPos(&at)) return;
  bool catches = !through && drawnAt(at);
  LONG_PTR style = GetWindowLongPtrW(window, GWL_EXSTYLE), wanted = catches ? style & ~WS_EX_TRANSPARENT : style | WS_EX_TRANSPARENT;
  if (style != wanted) SetWindowLongPtrW(window, GWL_EXSTYLE, wanted);
}

static bool hidden = false;
static void watchFullScreen() {
  QUERY_USER_NOTIFICATION_STATE now = QUNS_ACCEPTS_NOTIFICATIONS;
  SHQueryUserNotificationState(&now);
  bool full = hideFull && (now == QUNS_BUSY || now == QUNS_RUNNING_D3D_FULL_SCREEN || now == QUNS_PRESENTATION_MODE);
  if (full == hidden) return;
  hidden = full;
  ShowWindow(window, hidden ? SW_HIDE : SW_SHOWNOACTIVATE);
  if (controller) controller->put_IsVisible(!hidden);
}

static bool swapping = false; // one window makes way for the other kind
static NOTIFYICONDATAW tray = { sizeof tray };
static UINT taskbarMade;
static POINT pressed;
static RECT pressedAt;
static int turnedFrom;

static LRESULT CALLBACK handle(HWND hwnd, UINT message, WPARAM w, LPARAM l) {
  if (message == taskbarMade && taskbarMade) { Shell_NotifyIconW(NIM_ADD, &tray); return 0; }
  switch (message) {
    case WM_MOUSEACTIVATE: return MA_NOACTIVATE;
    case WM_LBUTTONDOWN:
      GetCursorPos(&pressed);
      GetWindowRect(hwnd, &pressedAt);
      turnedFrom = pressed.x;
      SetCapture(hwnd);
      return 0;
    case WM_MOUSEMOVE:
      if (GetCapture() == hwnd) {
        POINT at;
        GetCursorPos(&at);
        if (locked) { if (at.x != turnedFrom) { turn((at.x - turnedFrom) * .0085); turnedFrom = at.x; } }
        else SetWindowPos(hwnd, nullptr, pressedAt.left + at.x - pressed.x, pressedAt.top + at.y - pressed.y, 0, 0, SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE);
      }
      return 0;
    case WM_LBUTTONUP:
      if (GetCapture() == hwnd) {
        ReleaseCapture();
        POINT at;
        GetCursorPos(&at);
        if (!locked && (at.x != pressed.x || at.y != pressed.y)) rememberPlace();
      }
      return 0;
    case WM_MOUSEWHEEL: {
      static int rolled = 0; // a touchpad sends many small parts of one step
      rolled += GET_WHEEL_DELTA_WPARAM(w);
      int steps = rolled / WHEEL_DELTA;
      rolled %= WHEEL_DELTA;
      if (!steps) return 0;
      if (GET_KEYSTATE_WPARAM(w) & MK_CONTROL) setSize(size + steps * 10);
      else if (GetAsyncKeyState(VK_MENU) < 0) setOpacity(opacity + steps * 10);
      else turn(steps * 3.14159265358979 / 20); // one step of the room: 9 degrees
      return 0;
    }
    case WM_RBUTTONUP: showMenu(); return 0;
    case WM_APP: if (l == WM_RBUTTONUP || l == WM_LBUTTONUP) showMenu(); return 0;
    case WM_TIMER:
      if (w == 1) watchMouse();
      if (w == 2) { watchFullScreen(); if (plain && shownTime != timeOfDay()) show(); }
      if (w == 3) { KillTimer(hwnd, 3); sinceTime = usedTime(); since = GetTickCount64(); }
      return 0;
    case WM_MOVE: if (controller) controller->NotifyParentWindowPositionChanged(); return 0;
    case WM_DISPLAYCHANGE: case WM_DPICHANGED: place(); return 0;
    case WM_SETTINGCHANGE: if (w == SPI_SETWORKAREA) place(); return 0;
    case WM_APP + 1: show(); return 0;
    case WM_DESTROY:
      if (swapping) return 0;
      Shell_NotifyIconW(NIM_DELETE, &tray);
      if (controller) controller->Close();
      PostQuitMessage(0);
      return 0;
  }
  return DefWindowProcW(hwnd, message, w, l);
}

// ---- the two kinds of window: one for the web part, one that only shows a stored picture
static void makeWindow(bool forPicture) {
  HWND old = window;
  if (old) {
    Shell_NotifyIconW(NIM_DELETE, &tray);
    if (controller) controller->Close();
    web.Reset(); controller.Reset(); environment.Reset(); visual.Reset(); target.Reset(); composition.Reset();
  }
  plain = forPicture;
  hidden = false;
  window = CreateWindowExW(WS_EX_TOPMOST | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE | WS_EX_LAYERED | WS_EX_TRANSPARENT | (plain ? 0 : WS_EX_NOREDIRECTIONBITMAP),
    L"NearoDesk", L"Nearo", WS_POPUP, 0, 0, 10, 10, nullptr, nullptr, GetModuleHandleW(nullptr), nullptr);
  if (old) { swapping = true; DestroyWindow(old); swapping = false; }
  tray.hWnd = window;
  Shell_NotifyIconW(NIM_ADD, &tray);
  SetTimer(window, 1, 60, nullptr);
  SetTimer(window, 2, 1000, nullptr);
  countAgain();
}
static void startWeb() {
  makeWindow(false);
  SetLayeredWindowAttributes(window, 0, 255, LWA_ALPHA);
  HRESULT result = DCompositionCreateDevice2(nullptr, IID_PPV_ARGS(&composition));
  if (SUCCEEDED(result)) result = composition->CreateTargetForHwnd(window, TRUE, &target);
  if (SUCCEEDED(result)) result = composition->CreateVisual(&visual);
  if (FAILED(result)) return fail(L"這台電腦不能顯示沒有框的畫面。", result);
  target->SetRoot(visual.Get());
  place();
  ShowWindow(window, SW_SHOWNOACTIVATE);
  result = CreateCoreWebView2EnvironmentWithOptions(nullptr, (folder + L"\\web").c_str(), nullptr,
    Callback<ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler>([](HRESULT result, ICoreWebView2Environment *made) -> HRESULT {
      if (FAILED(result)) { fail(L"打不開 Windows 內建的網頁引擎（WebView2）。", result); return result; }
      environment = made;
      ComPtr<ICoreWebView2Environment3> third;
      environment.As(&third);
      return third->CreateCoreWebView2CompositionController(window, Callback<ICoreWebView2CreateCoreWebView2CompositionControllerCompletedHandler>(begin).Get());
    }).Get());
  if (FAILED(result)) fail(L"找不到 Windows 內建的網頁引擎（WebView2）。", result);
}
static void show() {
  wstring time = timeOfDay();
  if (saver && readPicture(pictureFile(time))) {
    shownTime = time;
    roomWidth = sheetWidth / ACROSS; roomHeight = sheetHeight / DOWN;
    findDrawn();
    if (!plain || !window) makeWindow(true);
    place();
    if (!hidden) ShowWindow(window, SW_SHOWNOACTIVATE);
  } else if (window && !plain) open(); // nothing to do yet if the web part is still starting: it opens the page itself
  else startWeb(); // in power saving, only until the page has drawn its pictures
}

int WINAPI wWinMain(HINSTANCE self, HINSTANCE, PWSTR, int) {
  CreateMutexW(nullptr, TRUE, L"NearoDesk");
  if (GetLastError() == ERROR_ALREADY_EXISTS) return 0;
  CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED);
  PWSTR local = nullptr;
  SHGetKnownFolderPath(FOLDERID_LocalAppData, 0, nullptr, &local);
  folder = wstring(local) + L"\\NearoDesk";
  CoTaskMemFree(local);
  CreateDirectoryW(folder.c_str(), nullptr);
  settingsFile = folder + L"\\settings.ini";
  readSettings();

  WNDCLASSW kind = {};
  kind.lpfnWndProc = handle;
  kind.hInstance = self;
  kind.hIcon = LoadIconW(self, MAKEINTRESOURCEW(1));
  kind.hCursor = LoadCursorW(nullptr, IDC_HAND);
  kind.lpszClassName = L"NearoDesk";
  RegisterClassW(&kind);
  tray.uFlags = NIF_ICON | NIF_MESSAGE | NIF_TIP;
  tray.uCallbackMessage = WM_APP;
  tray.hIcon = (HICON)LoadImageW(self, MAKEINTRESOURCEW(1), IMAGE_ICON, GetSystemMetrics(SM_CXSMICON), GetSystemMetrics(SM_CYSMICON), 0);
  wcscpy_s(tray.szTip, L"Nearo");
  taskbarMade = RegisterWindowMessageW(L"TaskbarCreated");
  show();
  countAgain();
  MSG message;
  while (GetMessageW(&message, nullptr, 0, 0) > 0) { TranslateMessage(&message); DispatchMessageW(&message); }
  return (int)message.wParam;
}
