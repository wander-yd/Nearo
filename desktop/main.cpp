// Nearo on the desktop: the room in a window without a frame or background, on top of the others.
// The room itself is a web page (page/) shown by Windows' own WebView2. This program owns the
// window, the mouse and the menu. The messages between the two are listed in page/desk.js.
// Power saving: the page draws the room once from every side, then the web part is closed and
// this program shows those pictures by itself. link.h talks to Nearo; card.h is what the mouse opens, panel.h the right button.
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
#include <memory>
#include <string>
#include <utility>
#include <vector>
#include "WebView2.h"
#include "files.h"
using Microsoft::WRL::Callback;
using Microsoft::WRL::ComPtr;
using std::wstring;

#ifndef BUILD
#define BUILD 15 // raise it for every version that goes on the site; computers with a lower one update themselves
#endif
static const wstring VERSION = std::to_wstring(BUILD); // in the names of kept pictures, so a new version draws its own
static const wchar_t *SITE = L"https://nearo.desk";
static HWND window;
static ComPtr<IDCompositionDevice> composition;
static ComPtr<IDCompositionTarget> target;
static ComPtr<IDCompositionVisual> visual;
static ComPtr<ICoreWebView2Environment> environment;
static ComPtr<ICoreWebView2Controller> controller;
static ComPtr<ICoreWebView2> web;
static HWND painter; // in power saving: a window nobody sees, only there while the page draws new pictures
static int webTurn = 0; // counts the times the web part was started or closed, so a late answer is ignored
static bool plain = false; // the window shows a stored picture, without the web part

// ---- settings, kept in %LOCALAPPDATA%\NearoDesk\settings.ini
static wstring folder, settingsFile;
static wstring look = L"floor";
static int saver = 0, size = 100, opacity = 100, locked = 0, through = 0, hideFull = 1;
static int sky = 1; // the weather shows; 0: never, whatever is chosen in Nearo
static int front = 1; // always before other windows; 0: on the desktop, behind them
static int tilt = 35; // how high the camera looks from: 20, 35 or 50 degrees
static double angle = 0; // which side of the room is seen, kept for each look
static int placed = 0, right = 0, bottom = 0; // where they dragged it: its bottom right corner
enum { FREE, HALF, TAB };
static int tuck = FREE, tuckSide = 1, tuckX = 0, tuckY = 0; // pushed into the edge of the screen, see tuck.h: 1 is the right one, and a point just inside it at the room's middle
static bool peeking = false; // out for a moment, from behind the tab
static wstring tabSays; // a wave or a heart, on the tab for a moment
static ULONGLONG saysUntil = 0;

static int readNumber(const wchar_t *key, int otherwise) { return (int)GetPrivateProfileIntW(L"nearo", key, otherwise, settingsFile.c_str()); }
static wstring readText(const wchar_t *key, const wstring &otherwise) {
  wchar_t text[64];
  GetPrivateProfileStringW(L"nearo", key, otherwise.c_str(), text, 64, settingsFile.c_str());
  return text;
}
static void keep(const wchar_t *key, const wstring &value) { WritePrivateProfileStringW(L"nearo", key, value.c_str(), settingsFile.c_str()); }
static void keep(const wchar_t *key, int value) { keep(key, std::to_wstring(value)); }
#include "words.h"
#include "link.h"
#include "room.h"
#include "acts.h"
static void readAngle() {
  wstring text = readText((L"angle-" + look).c_str(), L"");
  angle = text.empty() ? 3.14159265358979 / (look == L"duo" ? 2 : 4) : _wtof(text.c_str());
}
static void readSettings() {
  look = readText(L"look", look);
  saver = readNumber(L"saver", saver);
  size = std::clamp(readNumber(L"size", size), 30, 400);
  opacity = std::clamp(readNumber(L"opacity", opacity), 20, 100);
  locked = readNumber(L"locked", locked);
  through = readNumber(L"through", through);
  hideFull = readNumber(L"hideFull", hideFull);
  front = readNumber(L"front", front);
  sky = readNumber(L"sky", sky);
  tilt = readNumber(L"tilt", tilt);
  if (tilt != 20 && tilt != 50) tilt = 35;
  placed = readNumber(L"placed", 0);
  right = readNumber(L"right", 0);
  bottom = readNumber(L"bottom", 0);
  tuck = std::clamp(readNumber(L"tuck", FREE), (int)FREE, (int)TAB);
  tuckSide = readNumber(L"tuckSide", 1) < 0 ? -1 : 1;
  tuckX = readNumber(L"tuckX", 0);
  tuckY = readNumber(L"tuckY", 0);
  readAngle();
}

// ---- where the window is. The page says how many room pixels it needs; at 100% each is two screen pixels.
static int roomWidth = 232, roomHeight = 226;
static int columns = 0, rows = 0;
static double heads[4]; // just above both heads, in room pixels from the left and the top
static std::vector<double> sheetHeads; // the same for every side of the stored picture
static wstring mask; // '1' where something is drawn

static int emptyBelow(int height) { // clear rows under the picture, so its feet stand on the taskbar
  if (!rows) return 0;
  int last = rows - 1;
  while (last > 0 && mask.find(L'1', (size_t)last * columns) >= (size_t)(last + 1) * columns) last--;
  return (rows - 1 - last) * height / rows;
}
static void paint();
static void raisePanel();
static void raiseCard();
static void drawPanel();
static void openPanel(bool fromClock, bool toDo = false);
static bool menuOpen = false; // the panel is open
static int sliding = 0;       // the slider on it being dragged
static HWND deepest;                 // never shown, below every other window: tells when the desktop itself was called up
static ULONGLONG liftedUntil = 0;    // called while it is behind other windows: for a moment it comes to the front
// "Show desktop" puts the desktop before the other windows. What stands on the desktop has to come along then.
static bool desktopCalled() {
  for (HWND other = GetWindow(deepest, GW_HWNDPREV); other; other = GetWindow(other, GW_HWNDPREV)) {
    wchar_t kind[40];
    if (IsWindowVisible(other) && GetClassNameW(other, kind, 40) && (!wcscmp(kind, L"WorkerW") || !wcscmp(kind, L"Progman"))) return true;
  }
  return false;
}
static HWND depth() { return front || GetTickCount64() < liftedUntil || desktopCalled() ? HWND_TOPMOST : HWND_BOTTOM; }
// Is this side of the screen really the end? Next to a second screen the room would show up there.
static bool endsHere(const MONITORINFO &info, int side, const RECT &at) {
  const LONG x = side > 0 ? info.rcMonitor.right + 4 : info.rcMonitor.left - 4;
  for (LONG y : { at.top, (at.top + at.bottom) / 2, at.bottom })
    if (MonitorFromPoint({ x, std::clamp(y, info.rcMonitor.top, info.rcMonitor.bottom - 1) }, MONITOR_DEFAULTTONULL)) return false;
  return true;
}
static HWND tab_;        // what stays of the room when it is pushed in all the way, see tuck.h
static RECT tabWork;     // the part of the screen it can be on
static bool hidden = false; // something fills the screen
static bool away() { return tuck == TAB && !peeking; } // only the tab is there
static bool gliding = false;
static POINT glideFrom, glideTo;
static ULONGLONG glidingSince = 0;
static void showRoom() { // the web part draws nothing while it can't be seen, but it has to start first
  const bool on = !hidden && (!away() || gliding);
  if (bool(IsWindowVisible(window)) != on) ShowWindow(window, on ? SW_SHOWNOACTIVATE : SW_HIDE);
  if (controller && !painter) controller->put_IsVisible(on || roomAsked);
}
static void place(bool slide = false);
static void glide() {
  const double t = std::min(1.0, (GetTickCount64() - glidingSince) / 200.0), part = 1 - (1 - t) * (1 - t);
  SetWindowPos(window, nullptr, glideFrom.x + (int)std::lround((glideTo.x - glideFrom.x) * part), glideFrom.y + (int)std::lround((glideTo.y - glideFrom.y) * part), 0, 0, SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE);
  if (t < 1) return;
  KillTimer(window, 4);
  gliding = false;
  showRoom();
  place();
}
static void place(bool slide) {
  double k = 2.0 * size / 100 * std::max(1.0, std::round(GetDpiForWindow(window) / 96.0 - .01));
  int w = (int)std::lround(roomWidth * k), h = (int)std::lround(roomHeight * k), x = 0, y = 0, out = 0;
  MONITORINFO info = { sizeof info };
  if (tuck) {
    HMONITOR there = MonitorFromPoint({ tuckX, tuckY }, MONITOR_DEFAULTTONULL);
    if (there) GetMonitorInfoW(there, &info);
    const RECT &work = tabWork = info.rcWork;
    size_t first = mask.find(L'1');
    const int above = rows && first != wstring::npos ? (int)(first / columns) * h / rows : 0;
    y = std::clamp(tuckY - h / 2, (int)work.top - above, std::max((int)work.top - above, (int)work.bottom - (rows ? h - emptyBelow(h) : h / 2))); // not known yet how much is empty: then where it was
    if (!there || !endsHere(info, tuckSide, { 0, y, 0, y + h })) { tuck = FREE; peeking = false; keep(L"tuck", tuck); } // that screen is gone, or another one is beside it
    else {
      out = tuckSide > 0 ? work.right : work.left - w; // just out of sight
      x = tuck == HALF ? (tuckSide > 0 ? work.right - w / 2 : work.left - w + w / 2) : tuckSide > 0 ? work.right - w : work.left;
    }
  }
  if (!tuck && placed) {
    x = right - w; y = bottom - h;
    RECT now = { x, y, x + w, y + h };
    if (!MonitorFromRect(&now, MONITOR_DEFAULTTONULL)) placed = 0; // that screen is gone
  }
  if (!tuck && !placed) {
    GetMonitorInfoW(MonitorFromPoint({ 0, 0 }, MONITOR_DEFAULTTOPRIMARY), &info);
    x = info.rcWork.right - w - 12;
    y = info.rcWork.bottom - h + emptyBelow(h);
  }
  RECT was;
  GetWindowRect(window, &was);
  BOOL moves = TRUE;
  SystemParametersInfoW(SPI_GETCLIENTAREAANIMATION, 0, &moves, 0);
  if (slide && moves && !hidden) { // to its place, or out of sight behind the tab
    if (!IsWindowVisible(window)) was.left = tuck ? out : tuckSide > 0 ? tabWork.right : tabWork.left - w;
    glideFrom = { was.left, was.top }; glideTo = { away() ? out : x, y };
    glidingSince = GetTickCount64();
    gliding = true;
    SetWindowPos(window, depth(), glideFrom.x, glideFrom.y, w, h, SWP_NOACTIVATE);
    SetTimer(window, 4, 15, nullptr);
  } else if (gliding && glideTo.x == (away() ? out : x) && glideTo.y == y && was.right - was.left == w) {} // on its way there
  else {
    if (gliding) { KillTimer(window, 4); gliding = false; }
    glideTo = { x, y };
    SetWindowPos(window, depth(), x, y, w, h, SWP_NOACTIVATE);
  }
  if (controller && !painter) controller->put_Bounds({ 0, 0, w, h });
  if (plain) paint();
  if (slide || IsWindowVisible(window)) showRoom(); // at the start it shows itself, once there is a picture
  raiseCard();
  raisePanel();
}
static void rememberPlace() {
  RECT r;
  GetWindowRect(window, &r);
  placed = 1; right = r.right; bottom = r.bottom;
  keep(L"placed", 1); keep(L"right", right); keep(L"bottom", bottom);
}

// ---- the page
static wstring timeOfDay() {
  if (daylight != L"auto") return daylight;
  SYSTEMTIME now;
  GetLocalTime(&now);
  return now.wHour >= 7 && now.wHour < 17 ? L"day" : now.wHour >= 17 && now.wHour < 19 ? L"evening" : L"night";
}
static wstring sceneHere() {
  wstring scene = sceneNow(timeOfDay());
  if (sky && look == L"cabin" && weather != L"clear") scene.insert(1, L"\"weather\":\"" + weather + L"\","); // in its window; see weather.h for the others
  return scene;
}
static void say(const wstring &text) { if (web) web->PostWebMessageAsString(text.c_str()); }
static wstring sceneShown; // what the page or the picture shows now
static wstring keyOf(const wstring &scene);
static wstring inUrl(const wstring &text) {
  wstring safe;
  for (char c : utf8(text)) {
    wchar_t code[4];
    swprintf_s(code, L"%%%02X", (unsigned char)c);
    safe += code;
  }
  return safe;
}
static wstring wornNow() { return me.look.empty() ? std::to_wstring(seat) : me.look; } // or whose usual one it is
static void open() {
  if (forTiles) {
    if (!web) return;
    if (roomFiles.empty()) loadRoom();
    web->Navigate((wstring(SITE) + L"/index.html?look=cabin&tiles=" + inUrl(wornNow())).c_str());
    return;
  }
  sceneShown = sceneHere();
  wstring url = wstring(SITE) + L"/index.html?look=" + look + L"&scene=" + inUrl(sceneShown) + L"&key=" + keyOf(sceneShown) + L"&saver=" + std::to_wstring(saver)
    + L"&tilt=" + std::to_wstring(tilt) + L"&angle=" + std::to_wstring(angle) + L"&opacity=" + std::to_wstring(opacity / 100.0);
  if (!web) return;
  if (!painter) seatsShown = seatsSwapped;
  if (roomFiles.empty()) loadRoom();
  roomAsked = GetTickCount64();
  web->Navigate(url.c_str());
  if (away()) showRoom(); // drawn even so, until it says that it is ready
}

// ---- power saving: 40 pictures of the room on one sheet, 8 across, one for every 9 degrees
static const int ACROSS = 8, DOWN = 5;
static std::vector<BYTE> sheet; // blue, green, red, how solid
static int sheetWidth = 0, sheetHeight = 0;
static void show();

static wstring keyOf(const wstring &scene) { // the same look and the same scene give the same name
  ULONGLONG n = 14695981039346656037ULL;
  for (wchar_t c : look + (tilt == 35 ? L"" : std::to_wstring(tilt)) + scene) { n ^= c; n *= 1099511628211ULL; }
  wchar_t text[24];
  swprintf_s(text, L"%016llx", n);
  return VERSION + L"-" + roomName() + L"-" + text;
}
static wstring pictures() { return folder + L"\\pictures"; }
static wstring pictureFile(const wstring &key) { return pictures() + L"\\" + key + L".png"; }
static void tidyPictures() { // the 60 used last stay, and none from an older version or room
  std::vector<std::pair<ULONGLONG, wstring>> all;
  WIN32_FIND_DATAW found;
  HANDLE search = FindFirstFileW((pictures() + L"\\*.png").c_str(), &found);
  if (search == INVALID_HANDLE_VALUE) return;
  do {
    wstring name = found.cFileName;
    ULONGLONG used = (ULONGLONG)found.ftLastWriteTime.dwHighDateTime << 32 | found.ftLastWriteTime.dwLowDateTime;
    all.push_back({ name.rfind(VERSION + L"-" + roomName() + L"-", 0) == 0 ? used : 0, name });
  } while (FindNextFileW(search, &found));
  FindClose(search);
  std::sort(all.rbegin(), all.rend());
  for (size_t i = 0; i < all.size(); i++) if (i >= 60 || !all[i].first) DeleteFileW((pictures() + L"\\" + all[i].second).c_str());
}
static void storePicture(const wstring &text) { // "picture <key> <the file as base64>"
  size_t from = text.find(L' ') + 1, to = text.find(L' ', from);
  if (to == wstring::npos) return;
  wstring key = text.substr(from, to - from);
  const wchar_t *data = text.c_str() + to + 1;
  DWORD length = 0;
  if (key.find_first_not_of(L"0123456789abcdef-") != wstring::npos || !CryptStringToBinaryW(data, 0, CRYPT_STRING_BASE64, nullptr, &length, nullptr, nullptr)) return;
  std::string bytes(length, 0);
  CryptStringToBinaryW(data, 0, CRYPT_STRING_BASE64, (BYTE *)bytes.data(), &length, nullptr, nullptr);
  CreateDirectoryW(pictures().c_str(), nullptr);
  if (writeFile(pictureFile(key), bytes)) { tidyPictures(); PostMessageW(ears, WM_APP + 1, 0, 0); } // not from inside the page's own call
}
static void usedNow(const wstring &path) {
  HANDLE file = CreateFileW(path.c_str(), FILE_WRITE_ATTRIBUTES, FILE_SHARE_READ | FILE_SHARE_WRITE, nullptr, OPEN_EXISTING, 0, nullptr);
  if (file == INVALID_HANDLE_VALUE) return;
  FILETIME now;
  GetSystemTimeAsFileTime(&now);
  SetFileTime(file, nullptr, nullptr, &now);
  CloseHandle(file);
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
  std::string bytes = readFile(path); // the page adds where the heads are after the picture's end
  size_t from = bytes.rfind("heads ");
  sheetHeads.clear();
  if (from != std::string::npos) for (const char *at = bytes.c_str() + from + 5; *at; ) { char *end; double n = strtod(at, &end); if (end == at) break; sheetHeads.push_back(n); at = end; }
  std::vector<BYTE> next((size_t)w * h * 4);
  if (FAILED(pixels->CopyPixels(nullptr, w * 4, (UINT)next.size(), next.data()))) return false;
  sheet.swap(next);
  sheetWidth = (int)w; sheetHeight = (int)h;
  return true;
}
static int sideNow() { // which side is being looked at
  int n = (int)std::lround((angle - 3.14159265358979 / 4) / (3.14159265358979 / 20)) % (ACROSS * DOWN);
  return n < 0 ? n + ACROSS * DOWN : n;
}
static const BYTE *side() { // its first pixel
  int n = sideNow();
  return sheet.data() + ((size_t)(n / ACROSS) * roomHeight * sheetWidth + (size_t)(n % ACROSS) * roomWidth) * 4;
}
static void findDrawn() {
  if (sheetHeads.size() == (size_t)ACROSS * DOWN * 4) std::copy_n(sheetHeads.begin() + sideNow() * 4, 4, heads); else heads[0] = heads[2] = -1;
  const BYTE *from = side();
  columns = roomWidth; rows = roomHeight;
  mask.assign((size_t)columns * rows, L'0');
  for (int y = 0; y < rows; y++) for (int x = 0; x < columns; x++) if (from[((size_t)y * sheetWidth + x) * 4 + 3] > 40) mask[(size_t)y * columns + x] = L'1';
}
static void paint() {
  if (sheet.empty()) return;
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
static void chooseSeats();
static void turn(double by) {
  angle += by;
  keep((L"angle-" + look).c_str(), std::to_wstring(angle));
  if (plain) { if (!sheet.empty()) { findDrawn(); paint(); chooseSeats(); } } else say(L"turn " + std::to_wstring(by));
}

static void hear(const wstring &text) {
  if (text.rfind(L"tiles ", 0) == 0) {
    if (storeTiles(text) && menuOpen) { readTiles(true); drawPanel(); }
    if (painter) PostMessageW(ears, WM_APP + 1, 0, 0); // not from inside the page's own call
    return;
  }
  if (painter && text.rfind(L"picture ", 0)) return; // only its pictures count
  if (text.rfind(L"size ", 0) == 0) {
    if (swscanf_s(text.c_str(), L"size %d %d", &roomWidth, &roomHeight) == 2) place();
  } else if (text.rfind(L"mask ", 0) == 0) {
    int w, h;
    size_t bits = text.rfind(L' ') + 1;
    if (swscanf_s(text.c_str(), L"mask %d %d", &w, &h) != 2 || text.size() - bits != (size_t)w * h) return;
    const bool first = !rows;
    columns = w; rows = h; mask = text.substr(bits);
    if ((tuck ? first : !placed) && GetCapture() != window) place(); // now it is known how far down its feet are
  } else if (text.rfind(L"heads ", 0) == 0) swscanf_s(text.c_str(), L"heads %lf %lf %lf %lf", heads, heads + 1, heads + 2, heads + 3), chooseSeats();
  else if (text.rfind(L"picture ", 0) == 0) storePicture(text);
  else if (text == L"ready") {
    roomAsked = 0;
    say(L"scene " + sceneShown); // it may have changed while the page started
    if (away()) showRoom();
  }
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
  ComPtr<IStream> stream;
  if (!roomFiles.empty()) {
    auto one = roomFiles.find(path);
    if (one != roomFiles.end()) stream.Attach(SHCreateMemStream((const BYTE *)one->second.data(), (UINT)one->second.size()));
  } else for (auto &file : files) if (path == file.name) {
    HRSRC found = FindResourceW(nullptr, MAKEINTRESOURCEW(file.id), RT_RCDATA);
    stream.Attach(SHCreateMemStream((const BYTE *)LockResource(LoadResource(nullptr, found)), SizeofResource(nullptr, found)));
  }
  if (stream) {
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
  if (FAILED(result)) { fail(T(L"打不開小屋的畫面。"), result); return result; }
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
  if (painter) controller->put_Bounds({ 0, 0, 100, 100 }); else place();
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
  wstring version = fill(T(L"Nearo 用量 · 第 {} 版"), VERSION);
  if (since) swprintf_s(text, T(L"模式：%s\n記憶體：%.0f MB\n處理器：平均 %.1f%%（過去 %.0f 分鐘）\n\n換模式後等幾分鐘再看，會比較準。"), saver ? T(L"省電") : T(L"即時 3D"), usedMemory, share, (GetTickCount64() - since) / 60000.0);
  else swprintf_s(text, T(L"模式：%s\n記憶體：%.0f MB\n\n剛開始，請等一分鐘再看處理器用量。"), saver ? T(L"省電") : T(L"即時 3D"), usedMemory);
  MessageBoxW(nullptr, text, version.c_str(), MB_OK | MB_TOPMOST | MB_SETFOREGROUND);
}

// ---- the card
#include "card.h"
#include "update.h"
#include "install.h"
#include "media.h"
#include "sounds.h"
static RECT roomDrawn() {
  RECT r;
  if (away() && tab_ && IsWindowVisible(tab_)) { GetWindowRect(tab_, &r); return r; }
  GetWindowRect(window, &r);
  size_t first = mask.find(L'1');
  if (rows && first != wstring::npos) r.top += (LONG)(first / columns) * (r.bottom - r.top) / rows;
  return r;
}
static bool headOf(int who, POINT &at) {
  RECT r;
  GetWindowRect(window, &r);
  double k = double(r.right - r.left) / roomWidth;
  if (seatsShown) who = 1 - who;
  if (!rows || heads[who * 2] <= 0) return false; // the room isn't drawn yet
  at = { r.left + (LONG)std::lround(heads[who * 2] * k), r.top + (LONG)std::lround(heads[who * 2 + 1] * k) };
  return true;
}
static bool onMate(POINT at) { // is the friend, or the animal in their place, there
  POINT head;
  RECT r;
  GetWindowRect(window, &r);
  double k = double(r.right - r.left) / roomWidth * (look == L"duo" ? 1.6 : 1);
  return headOf(1 - seat, head) && std::abs(at.x - head.x) < 15 * k && at.y >= head.y && at.y < head.y + 46 * k;
}
static void refresh();
// Half in the edge, the friend sits on the side that stays in sight: if their head is on the other one, the two change
// places. Who is on which side depends on how far the room is turned and on what they do, so the heads decide, and only
// once for each of those: some things are done at the same place whoever does them.
static void chooseSeats() {
  static wstring decidedFor;
  static bool decided = false;
  static ULONGLONG from = 0;
  const bool before = seatsSwapped;
  if (tuck != HALF || me.look.empty() || (matePresent && mate.look.empty())) { decidedFor.clear(); seatsSwapped = false; } // without a look of their own they would trade looks
  else {
    const wstring now = std::to_wstring(tuckSide) + look + std::to_wstring(sideNow()) + iconOf(me) + L" " + iconOf(mate) + (matePresent ? L"1" : L"0");
    if (now != decidedFor) { from = decidedFor.empty() ? 0 : GetTickCount64() + 1500; decidedFor = now; decided = false; } // they may still be on their way
    const double middle = roomWidth / 2.0, theirs = heads[(seatsShown ? seat : 1 - seat) * 2], own = heads[(seatsShown ? 1 - seat : seat) * 2];
    if (!decided && rows && seatsShown == seatsSwapped && GetTickCount64() >= from && theirs > 0 && own > 0 && (theirs - middle) * tuckSide > 0 && (own - middle) * tuckSide < 0) {
      seatsSwapped = !seatsSwapped;
      decided = true;
    }
  }
  if (before != seatsSwapped) seatsWaiting = true; // the scene follows with the next tick, not from inside a message
}
static void play(int who, const wchar_t *kind) { if (!plain) say(L"react " + std::to_wstring(seatsShown ? 1 - who : who) + L" " + kind); }
static bool stopped = false; // the focus was ended by hand
static Person before_;        // the focus that was stopped a moment ago
static ULONGLONG undoUntil = 0;
static bool canUndo() { return GetTickCount64() < undoUntil && timerOf(me) != FOCUSING && before_.end > nowMs() + 5000; }
static void doAct(const Act &one) { // now, or during the focus
  undoUntil = 0;
  if (timerOf(me) == FOCUSING) {
    actDuring(one);
    nextAct = one;
    keepChoices();
  } else {
    if (timerOf(me) == RESTING) me.end = 0; // picking a status ends the break
    me.status = one.kind;
    if (one.kind == L"custom") { me.emoji = one.emoji; me.words = one.words; }
  }
  sendMine();
  refresh();
}
static void press(int id) {
  long long now = nowMs();
  if (id == SIGN_IN) askForCode();
  else if (id == PICK_STATUS) return openPanel(false, true);
  else if (id == PICK_TIME || id == TAP_MATE) {
    auto what = id == PICK_TIME ? TIMES : MATE;
    opened = opened == what ? CLOSED : what;
  } else if (id >= SHORT_FOCUS && id <= MORE_TIME) {
    focusFor = id == SHORT_FOCUS ? 25 : id == LONG_FOCUS ? 50 : id == OPEN_FOCUS ? 0 : !focusFor ? 25 : std::clamp(focusFor + (id == LESS_TIME ? -5 : 5), 5, 120);
    keep(L"focus", focusFor);
    undoUntil = 0;
  } else if (id == HOME_PAGE) openSite();
  else if (id == WAVE || id == HEART) {
    if (GetTickCount64() - wavedAt < 3000) return;
    const wchar_t *kind = id == WAVE ? L"wave" : L"heart";
    if (!send(wstring(L"{\"react\":\"") + kind + L"\"}")) return;
    wavedAt = GetTickCount64();
    if (mate.later && timerOf(mate) == FOCUSING) announce(T(L"對方專注結束後會看到"));
    else { play(seat, kind); if (plain) announce(id == WAVE ? T(L"你揮了揮手 👋") : T(L"你送了愛心 ❤️")); }
  } else if (id == TIMER && canUndo()) { // it goes on as if nothing had happened
    me.end = before_.end; me.up = before_.up; me.rest = before_.rest; me.from = before_.from;
    undoUntil = 0;
    stopped = false;
    sendMine();
  } else if (id == TIMER) { // as on the page: only a focus without a set length has a break when you stop it
    stopped = timerOf(me) == FOCUSING;
    undoUntil = stopped ? GetTickCount64() + 8000 : 0;
    before_ = me;
    if (!stopped && !nextAct.kind.empty()) actDuring(nextAct); // chosen for it before
    bool counted = stopped && me.up && now - me.up >= 60000;
    me.rest = counted ? restAfter(now - me.up) : focusFor > 30 ? 2 * BREAK : BREAK;
    me.end = counted ? now : stopped ? 0 : now + (focusFor ? focusFor : 240) * 60000LL; // counting up stops by itself after four hours
    me.up = stopped || focusFor ? 0 : now;
    me.from = stopped || !focusFor ? 0 : now;
    opened = CLOSED;
    sendMine();
  }
  refresh();
}

// ---- the panel, on a right click or from the icon next to the clock
static const wchar_t *looks[] = { L"floor", L"cabin", L"duo" };
enum { LOOK = 50, SAVER = 60, LOCK, THROUGH, FRONT, HIDE_FULL, CORNER, USE, STARTUP, TILT_LOW, TILT_MIDDLE, TILT_HIGH, REST_BREAKS, REST_SMALL, SKY, OPEN_SITE, SIGN, QUIT };

static void setSize(int value) { size = std::clamp(value, 30, 400); if (!sliding) keep(L"size", size); place(); drawPanel(); }
static void setOpacity(int value) {
  opacity = std::clamp(value, 20, 100);
  if (!sliding) keep(L"opacity", opacity);
  if (plain) paint(); else say(L"opacity " + std::to_wstring(opacity / 100.0));
  drawPanel();
}
static void comeBack(bool slide); // in tuck.h
static void choose(int id) {
  if (id >= LOOK && id < LOOK + 3) { look = looks[id - LOOK]; keep(L"look", look); rows = 0; readAngle(); show(); countAgain(); }
  else switch (id) {
    case SAVER: saver = !saver; keep(L"saver", saver); show(); countAgain(); break;
    case LOCK: locked = !locked; keep(L"locked", locked); break;
    case THROUGH: through = !through; keep(L"through", through); break;
    case FRONT: front = !front; keep(L"front", front); liftedUntil = 0; place(); break;
    case SKY: sky = !sky; keep(L"sky", sky); if (look == L"cabin") show(); break;
    case HIDE_FULL: hideFull = !hideFull; keep(L"hideFull", hideFull); break;
    case CORNER: placed = 0; keep(L"placed", 0); if (tuck) comeBack(false); else place(); break;
    case USE: showUse(); break;
    case REST_BREAKS: restBreaks = !restBreaks; keep(L"breaks", restBreaks); break;
    case REST_SMALL: restSmall = !restSmall; keep(L"small", restSmall); break;
    case TILT_LOW: case TILT_MIDDLE: case TILT_HIGH:
      tilt = id == TILT_LOW ? 20 : id == TILT_HIGH ? 50 : 35;
      keep(L"tilt", tilt);
      if (saver) show(); else say(L"tilt " + std::to_wstring(tilt));
      break;
    case STARTUP: startWithWindows(!startsWithWindows()); break;
    case OPEN_SITE: press(HOME_PAGE); break;
    case SIGN:
      if (linked == SIGNED_OUT) askForCode();
      else if (MessageBoxW(nullptr, T(L"要在這台電腦登出 Nearo 嗎？"), L"Nearo", MB_OKCANCEL | MB_TOPMOST | MB_SETFOREGROUND) == IDOK) { DeleteFileW(tokenFile().c_str()); DeleteFileW(mineFile().c_str()); useToken(L""); }
      break;
    case QUIT: DestroyWindow(window); break;
  }
}
#include "panel.h"
#include "weather.h"
#include "icons.h"

// ---- the mouse
// With "through" on, clicks reach what is behind, unless Ctrl is held.
static bool passing() { return through && GetAsyncKeyState(VK_CONTROL) >= 0; }
static bool drawnAt(POINT screen) {
  RECT r;
  GetWindowRect(window, &r);
  if (!PtInRect(&r, screen)) return false;
  if (!rows) return true;
  int column = (screen.x - r.left) * columns / std::max(1L, r.right - r.left), row = (screen.y - r.top) * rows / std::max(1L, r.bottom - r.top);
  return mask[(size_t)row * columns + column] == L'1';
}
static void watchCard() { // opens after a moment on the room, closes a moment after leaving both
  static ULONGLONG cameAt = 0, leftAt_ = 0;
  POINT at;
  RECT r, over;
  ULONGLONG now = GetTickCount64();
  GetCursorPos(&at);
  GetWindowRect(card, &r);
  GetWindowRect(bubble, &over);
  bool on = !hidden && !menuOpen && GetCapture() != window && ((!passing() && drawnAt(at) && WindowFromPoint(at) == window) || (cardShown && hovering && (PtInRect(&r, at) || (bubbleShown && PtInRect(&over, at)))));
  if (on) { leftAt_ = 0; if (!cameAt) cameAt = now; } else { cameAt = 0; if (!leftAt_) leftAt_ = now; }
  bool before = hovering;
  if (on && now - cameAt > 250) hovering = true;
  if (!on && (now - leftAt_ > 600 || menuOpen || GetCapture() == window)) hovering = false;
  if (!hovering) opened = CLOSED;
  bool show_ = !hidden && !menuOpen && (hovering || telling());
  if (show_ && cardShown && before != hovering) drawCard();
  showCard(show_);
  static size_t drawnAhead = 0; // their pictures take a moment each: ready before the list is opened
  if (cardShown && hovering && paper && letters && drawnAhead < std::size(statuses)) dotsOf(statuses[drawnAhead++].emoji);
}
// The taskbar is always on top too, and comes to the front when it is used. Stay before it.
static void stayInPlace() {
  const bool before = GetWindowLongPtrW(window, GWL_EXSTYLE) & WS_EX_TOPMOST, wanted = depth() == HWND_TOPMOST;
  if (before != wanted) SetWindowPos(window, depth(), 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
  if (!wanted) return;
  RECT mine, bar, both;
  GetWindowRect(window, &mine);
  for (HWND other = GetWindow(window, GW_HWNDPREV); other; other = GetWindow(other, GW_HWNDPREV)) {
    wchar_t kind[40];
    if (!GetClassNameW(other, kind, 40) || (wcscmp(kind, L"Shell_TrayWnd") && wcscmp(kind, L"Shell_SecondaryTrayWnd"))) continue;
    if (!IsWindowVisible(other) || !GetWindowRect(other, &bar) || !IntersectRect(&both, &mine, &bar)) continue;
    if (tuck == HALF && bar.bottom - bar.top > bar.right - bar.left) return; // at the side the room is pushed in there: it covers what is not to be seen
    SetWindowPos(window, HWND_TOPMOST, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
    raiseCard();
    return;
  }
  if (tuck == HALF) for (HWND other : { FindWindowW(L"Shell_TrayWnd", nullptr), FindWindowW(L"Shell_SecondaryTrayWnd", nullptr) })
    if (other && IsWindowVisible(other) && GetWindowRect(other, &bar) && bar.bottom - bar.top > bar.right - bar.left && IntersectRect(&both, &mine, &bar))
      SetWindowPos(window, other, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE); // just behind it
}
static void watchMouse() { // let clicks through wherever nothing is drawn
  if (GetCapture() == window) return;
  POINT at;
  if (!GetCursorPos(&at)) return;
  bool catches = !passing() && drawnAt(at);
  LONG_PTR style = GetWindowLongPtrW(window, GWL_EXSTYLE), wanted = catches ? style & ~WS_EX_TRANSPARENT : style | WS_EX_TRANSPARENT;
  if (style != wanted) SetWindowLongPtrW(window, GWL_EXSTYLE, wanted);
}

static void watchFullScreen() {
  QUERY_USER_NOTIFICATION_STATE now = QUNS_ACCEPTS_NOTIFICATIONS;
  SHQueryUserNotificationState(&now);
  bool full = hideFull && (now == QUNS_BUSY || now == QUNS_RUNNING_D3D_FULL_SCREEN || now == QUNS_PRESENTATION_MODE);
  if (full == hidden) return;
  hidden = full;
  showRoom();
}

// The new version starts when nobody is looking: no focus, no menu, and the mouse somewhere else.
static void updateWhenQuiet() {
  static int quiet = 0, tried = 0;
  bool busy = hidden || menuOpen || asking || hovering || telling() || timerOf(me) == FOCUSING || soundOn[MUSIC] || soundOn[AROUND] || GetCapture() == window;
  quiet = updateReady && !busy ? quiet + 1 : 0;
  if (quiet < 10 || tried >= 3) return;
  quiet = 0; tried++;
  if (!startNew()) updateReady = tried < 3;
}
static void closePainter();
static void startWeb(HWND host);
static ULONGLONG paintingSince = 0, paintingMost = 90000;
static void watchPainter() { // one that never finishes would leave the old picture up for good
  if (!painter || GetTickCount64() - paintingSince < paintingMost) return;
  paintingMost = std::min<ULONGLONG>(paintingMost * 2, 30 * 60000);
  closePainter();
  show();
}
// The small pictures on the panel, once for every look and room. Power saving starts the web part for a moment.
static void tilesWhenQuiet() {
  static int tried = 0;
  static ULONGLONG askedAt = 0;
  const wstring key = tilesKey();
  if (key == tilesKept) return;
  if (key != tilesAsked) tried = 0;
  if (linked != ONLINE || tried >= 3 || !roomWaiting.empty() || roomAsked || painter || hidden || hovering || GetCapture() == window || (askedAt && GetTickCount64() - askedAt < 90000)) return;
  if (saver ? !plain || sheet.empty() : !web || plain) return;
  tried++;
  askedAt = GetTickCount64();
  tilesAsked = key;
  if (!saver) return say(L"tiles " + wornNow());
  forTiles = true;
  painter = CreateWindowExW(WS_EX_NOREDIRECTIONBITMAP, L"NearoNews", L"", WS_POPUP, 0, 0, 100, 100, nullptr, nullptr, GetModuleHandleW(nullptr), nullptr);
  paintingSince = GetTickCount64();
  startWeb(painter);
}
static void changeRoom(const wstring &hash) {
  useRoom(hash);
  if (saver) { closePainter(); show(); }
  else if (web) { roomFiles.clear(); open(); }
}
static void roomWhenQuiet() {
  if (!roomHash.empty() && roomAsked && GetTickCount64() - roomAsked > 60000) { roomAsked = 0; changeRoom(L""); } // it doesn't work: back to the one inside
  if (roomWaiting.empty() || updateReady || hidden || menuOpen || hovering || GetCapture() == window) return;
  changeRoom(std::exchange(roomWaiting, L""));
}
// ---- what comes from Nearo
static void refresh() { // shows how things are now, in the room, on the card and on the panel
  noteUsed();
  if (sceneHere() != sceneShown) {
    if (saver) show();
    else if (web) { say(L"scene " + (sceneShown = sceneHere())); seatsShown = seatsSwapped; }
  }
  drawCard();
  if (menuOpen && page == DOING) drawPanel();
}
static void everySecond() {
  static Timer before = IDLE;
  static bool started = false;
  Timer now = timerOf(me);
  if (started && before == FOCUSING && now != FOCUSING) {
    long long over = nowMs() - me.end;
    if (now == RESTING && over < 5000 && !stopped) {
      announce(fill(T(L"專注結束，休息 {} 分鐘 ☕"), std::to_wstring(me.rest / 60000)));
      if (!pageOpen) MessageBeep(MB_ICONASTERISK); // an open page rings by itself
    }
    if (heldWaves || heldHearts) {
      announce(mateName() + (heldWaves ? L" 👋 " + std::to_wstring(heldWaves) : L"") + (heldHearts ? L" ❤️ " + std::to_wstring(heldHearts) : L""));
      play(1 - seat, heldWaves ? L"wave" : L"heart");
      heldWaves = heldHearts = 0;
    }
  }
  before = now; started = true;
  chooseSeats();
  restMusic();
  restSounds();
  updateWhenQuiet();
  roomWhenQuiet();
  watchPainter();
  tilesWhenQuiet();
  refresh();
}
static void hearNews(const wstring &text) {
  JsonObject all = nullptr;
  if (!JsonObject::TryParse(text, all)) return;
  wstring type = textIn(all, L"type");
  if (type == L"sounds") { if (JsonObject handed = partOf(all, L"sounds")) hearHanded(handed); return drawPanel(); }
  if (type == L"choices") { if (JsonObject handed = partOf(all, L"choices")) { useChoices(handed); mergeWritten(); keepChoices(); } return; }
  if (type == L"fitting") return useFitting(all); // the panel shows it the next time it opens
  if (type == L"react") {
    wstring kind = textIn(all, L"kind");
    if (kind != L"wave" && kind != L"heart" && kind != L"drink") return;
    if (yesIn(all, L"mine")) return play(seat, kind.c_str());
    if (kind == L"drink") return play(1 - seat, L"drink");
    if (me.later && timerOf(me) == FOCUSING) { (kind == L"wave" ? heldWaves : heldHearts)++; return; }
    play(1 - seat, kind.c_str());
    if (away()) { tabSays = kind == L"wave" ? L"👋" : L"❤️"; saysUntil = GetTickCount64() + 3000; return; } // on the tab
    announce(fill(kind == L"wave" ? T(L"{} 向你揮手 👋") : T(L"{} 送你愛心 ❤️"), mateName()));
  } else if (type == L"pairing") hangUp(); // it starts again by asking who you are paired with
  else if (type == L"presence") {
    seat = numberIn(all, L"seat") == 1 ? 1 : 0;
    clockOff = (long long)numberIn(all, L"now") - nowMs();
    readDecor(all);
    readAir(all);
    bool before = matePresent;
    JsonObject friend_ = partOf(all, L"friend"), left = partOf(all, L"left"), own = partOf(all, L"me");
    wstring name = mate.name;
    mateLeft = !friend_ && left;
    if (friend_) readPerson(friend_, mate);
    else if (left) { wstring look_ = mate.look; readPerson(left, mate); mate.look = look_; mate.end = 0; leftAt = (long long)numberIn(left, L"at"); }
    matePresent = friend_ && (mate.online || (mate.away && timerOf(mate) == FOCUSING));
    if (mate.name.empty()) mate.name = name;
    if (own) {
      pageOpen = yesIn(own, L"page");
      wstring code = textIn(own, L"lang"); // the language of the page on this computer
      if (speak(code)) keep(L"language", code); // the refresh below shows it
      if (!yesIn(own, L"known") || unsent) sendMine(); // nobody told the server yet, or something was chosen without a connection
      else {
        wstring look_ = me.look, name_ = me.name;
        readPerson(own, me);
        if (me.look.empty()) me.look = look_;
        if (me.name.empty()) me.name = name_;
        if (firstNews && !pageOpen && (me.status == L"sleep" || me.status == L"out")) { backAgain(); sendMine(); }
        keepMine();
      }
    }
    if (!before && matePresent && !firstNews && timerOf(me) != FOCUSING && !away()) { announce(fill(T(L"{} 來了"), mateName())); play(seat, L"surprised"); }
    firstNews = false;
    refresh();
  }
}
static LRESULT CALLBACK handleNews(HWND hwnd, UINT message, WPARAM w, LPARAM l) {
  if (message == WM_APP + 1) { paintingMost = 90000; closePainter(); show(); return 0; }
  if (message < SAID_ME || message > SAID_SONG) return DefWindowProcW(hwnd, message, w, l);
  std::unique_ptr<wstring> text((wstring *)l);
  try {
    if (message == SAID_ME) {
      JsonObject all = nullptr;
      if (JsonObject::TryParse(*text, all)) {
        wstring name = textIn(all, L"name");
        if (!name.empty()) me.name = name;
        if (JsonObject look_ = partOf(all, L"look")) { // without the outfits that are kept with it
          JsonObject pet = partOf(look_, L"pet");
          me.pet = pet ? wstring(pet.Stringify()) : L"";
          for (auto extra : { L"slot", L"outfits", L"pet" }) if (look_.HasKey(extra)) look_.Remove(extra);
          me.look = look_.Stringify();
        }
        JsonObject pairing = partOf(all, L"pairing"), pair = pairing ? partOf(pairing, L"pair") : nullptr;
        mate.name = pair ? textIn(pair, L"name") : L"";
        if (!pair) { matePresent = mateLeft = false; }
      }
    } else if (message == SAID_NEWS) hearNews(*text);
    else if (message == SAID_LINK) {
      Link before = linked;
      linked = (Link)w;
      if (linked == SIGNED_OUT && before != SIGNED_OUT) { matePresent = mateLeft = false; me = Person(); mate = Person(); firstNews = true; askForCode(); }
      if (linked != ONLINE && linked != CONNECTING) matePresent = false;
      if (linked == ONLINE) SetEvent(lookNow); // the site restarts for a new version, and this connects again
      refresh();
    } else if (message == SAID_UPDATE) updateReady = true;
    else if (message == SAID_ROOM) roomWaiting = *text;
    else if (message == SAID_MEDIA) {
      size_t tab = text->find(L'\t');
      playing = (Playing)w;
      songTitle = text->substr(0, tab);
      songArtist = tab == wstring::npos ? L"" : text->substr(tab + 1);
      drawPanel();
    }
    else if (message == SAID_SONG) {
      songNow = *text;
      if (w == 1 && soundOn[MUSIC]) { soundOn[MUSIC] = false; announce(T(L"這首歌現在播不了")); }
      if (!soundOn[MUSIC]) songNow.clear();
      drawPanel();
    }
    else if (message == SAID_CLAIM) {
      if (w == 200) { keepToken(*text); linked = CONNECTING; useToken(*text); }
      answered((int)w);
    }
  } catch (...) {} // something unexpected in a message: keep what is shown
  return 0;
}

#include "tuck.h"

static bool swapping = false; // one window makes way for the other kind
static NOTIFYICONDATAW tray = { sizeof tray };
static UINT taskbarMade;
static int turnedFrom;

static LRESULT CALLBACK handle(HWND hwnd, UINT message, WPARAM w, LPARAM l) {
  if (message == taskbarMade && taskbarMade) { Shell_NotifyIconW(NIM_ADD, &tray); return 0; }
  switch (message) {
    case WM_MOUSEACTIVATE: return MA_NOACTIVATE;
    case WM_LBUTTONDOWN:
      closePanel(); // this window never becomes the active one, so the panel can't notice by itself
      GetCursorPos(&pressed);
      GetWindowRect(hwnd, &pressedAt);
      turnedFrom = pressed.x;
      SetCapture(hwnd);
      if (gliding) { KillTimer(hwnd, 4); gliding = false; }
      if (locked) beyond = 0; else hearPush(true);
      return 0;
    case WM_MOUSEMOVE:
      if (GetCapture() == hwnd) {
        POINT at;
        GetCursorPos(&at);
        if (locked) { if (at.x != turnedFrom) { turn((at.x - turnedFrom) * .0085); turnedFrom = at.x; } }
        else drag();
      }
      return 0;
    case WM_INPUT: pushed((HRAWINPUT)l); break; // Windows wants to see it too
    case WM_CAPTURECHANGED: hearPush(false); return 0;
    case WM_LBUTTONUP:
      if (GetCapture() == hwnd) {
        ReleaseCapture();
        POINT at;
        GetCursorPos(&at);
        bool moved = std::abs(at.x - pressed.x) + std::abs(at.y - pressed.y) + std::abs(beyond) > (tuck ? 5 : 0); // a click brings it back, also an unsteady one
        if (!locked && moved) letGo(at);
        if (!moved && tuck) comeBack(true);
        else if (!moved && onMate(at) && (bothHere() || !saidWhen().empty())) {
          hovering = true;
          press(TAP_MATE);
          showCard(true);
        } else if (!moved && opened != CLOSED) { opened = CLOSED; drawCard(); }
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
    case WM_RBUTTONUP: openPanel(false); return 0;
    case WM_APP + 2: if (!hidden) { liftedUntil = GetTickCount64() + 8000; if (tuck) comeBack(true); else place(); announce(T(L"在這裡 👋")); play(seat, L"wave"); } return 0; // the page asked for it
    case WM_APP: if (l == WM_RBUTTONUP || l == WM_LBUTTONUP) openPanel(true); return 0;
    case WM_TIMER:
      if (w == 1) { static int n = 0; watchMouse(); watchTab(); watchCard(); showWeather(); showIcons(); showTab(); if (std::exchange(seatsWaiting, false)) refresh(); if (!hidden && !menuOpen && n++ % 3 == 0) stayInPlace(); }
      if (w == 4) glide();
      if (w == 2) { watchFullScreen(); everySecond(); }
      if (w == 3) { KillTimer(hwnd, 3); sinceTime = usedTime(); since = GetTickCount64(); }
      return 0;
    case WM_MOVE: if (controller) controller->NotifyParentWindowPositionChanged(); return 0;
    case WM_DISPLAYCHANGE: case WM_DPICHANGED: place(); return 0;
    case WM_SETTINGCHANGE: if (w == SPI_SETWORKAREA) place(); return 0;
    case WM_POWERBROADCAST: if (w == PBT_APMRESUMEAUTOMATIC) { hangUp(); SetEvent(wake); } return TRUE;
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
static void closeWeb() {
  webTurn++;
  roomFiles.clear();
  roomAsked = 0;
  if (controller) controller->Close();
  web.Reset(); controller.Reset(); environment.Reset(); visual.Reset(); target.Reset(); composition.Reset();
}
static void closePainter() {
  if (!painter) return;
  closeWeb();
  DestroyWindow(painter);
  painter = nullptr;
  forTiles = false;
}
static void makeWindow(bool forPicture) {
  HWND old = window;
  if (old) {
    Shell_NotifyIconW(NIM_DELETE, &tray);
    if (!plain) closeWeb();
  }
  plain = forPicture;
  hidden = gliding = false;
  window = CreateWindowExW((front ? WS_EX_TOPMOST : 0) | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE | WS_EX_LAYERED | WS_EX_TRANSPARENT | (plain ? 0 : WS_EX_NOREDIRECTIONBITMAP),
    L"NearoDesk", L"Nearo", WS_POPUP, 0, 0, 10, 10, nullptr, nullptr, GetModuleHandleW(nullptr), nullptr);
  if (old) { swapping = true; DestroyWindow(old); swapping = false; }
  tray.hWnd = window;
  Shell_NotifyIconW(NIM_ADD, &tray);
  SetTimer(window, 1, 60, nullptr);
  SetTimer(window, 2, 1000, nullptr);
  countAgain();
}
static void startWeb(HWND host) { // the web part, in the window itself or in the painter
  int turn_ = ++webTurn;
  HRESULT result = DCompositionCreateDevice2(nullptr, IID_PPV_ARGS(&composition));
  if (SUCCEEDED(result)) result = composition->CreateTargetForHwnd(host, TRUE, &target);
  if (SUCCEEDED(result)) result = composition->CreateVisual(&visual);
  if (FAILED(result)) return fail(T(L"這台電腦不能顯示沒有框的畫面。"), result);
  target->SetRoot(visual.Get());
  result = CreateCoreWebView2EnvironmentWithOptions(nullptr, (folder + L"\\web").c_str(), nullptr,
    Callback<ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler>([turn_, host](HRESULT result, ICoreWebView2Environment *made) -> HRESULT {
      if (turn_ != webTurn) return S_OK;
      if (FAILED(result)) { fail(T(L"打不開 Windows 內建的網頁引擎（WebView2）。"), result); return result; }
      environment = made;
      ComPtr<ICoreWebView2Environment3> third;
      environment.As(&third);
      return third->CreateCoreWebView2CompositionController(host, Callback<ICoreWebView2CreateCoreWebView2CompositionControllerCompletedHandler>(
        [turn_](HRESULT result, ICoreWebView2CompositionController *made) -> HRESULT {
          if (turn_ == webTurn) return begin(result, made);
          ComPtr<ICoreWebView2Controller> late;
          if (made && SUCCEEDED(made->QueryInterface(IID_PPV_ARGS(&late)))) late->Close();
          return S_OK;
        }).Get());
    }).Get());
  if (FAILED(result)) fail(T(L"找不到 Windows 內建的網頁引擎（WebView2）。"), result);
}
static void show() {
  if (!saver) {
    closePainter();
    if (window && !plain) return open(); // nothing to do yet if the web part is still starting: it opens the page itself
    makeWindow(false);
    std::vector<BYTE>().swap(sheet);
    SetLayeredWindowAttributes(window, 0, 255, LWA_ALPHA);
    place();
    showRoom();
    return startWeb(window);
  }
  if (!plain || !window) { std::vector<BYTE>().swap(sheet); rows = 0; makeWindow(true); }
  wstring scene = sceneHere(), file = pictureFile(keyOf(scene));
  if (readPicture(file)) {
    sceneShown = scene;
    seatsShown = seatsSwapped;
    usedNow(file);
    closePainter(); // it may still be drawing what is no longer needed
    roomWidth = sheetWidth / ACROSS; roomHeight = sheetHeight / DOWN;
    findDrawn();
    place();
    showRoom();
    chooseSeats();
  } else if (!painter) { // the old picture stays until the new one is there
    painter = CreateWindowExW(WS_EX_NOREDIRECTIONBITMAP, L"NearoNews", L"", WS_POPUP, 0, 0, 100, 100, nullptr, nullptr, GetModuleHandleW(nullptr), nullptr);
    paintingSince = GetTickCount64();
    startWeb(painter);
  } else {
    const bool other = std::exchange(forTiles, false); // the room first; the small pictures get another turn
    if (web && (other || scene != sceneShown)) open();
  }
}

int WINAPI wWinMain(HINSTANCE self, HINSTANCE, PWSTR line, int) {
  CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED);
  folder = knownFolder(FOLDERID_LocalAppData) + L"\\NearoDesk";
  CreateDirectoryW(folder.c_str(), nullptr);
  settingsFile = folder + L"\\settings.ini";
  readTongue();
  if (wcsstr(line, L"--remove")) { removeAll(); return 0; }
  if (moveIn(line)) return 0;
  if (wcsstr(line, L"nearo:")) if (HWND other = FindWindowW(L"NearoDesk", nullptr)) { PostMessageW(other, WM_APP + 2, 0, 0); return 0; }
  HANDLE only = CreateMutexW(nullptr, TRUE, L"NearoDesk");
  if (GetLastError() == ERROR_ALREADY_EXISTS) { // one that is already open, maybe an older version, makes way
    if (HWND other = FindWindowW(L"NearoDesk", nullptr)) PostMessageW(other, WM_CLOSE, 0, 0);
    if (WaitForSingleObject(only, 8000) == WAIT_TIMEOUT) return 0;
  }
  readSettings();
  roomHash = readText(L"room", L"");
  if (!goodHash(roomHash)) roomHash.clear();
  roomGot = roomName();
  wchar_t other[200];
  GetPrivateProfileStringW(L"nearo", L"server", server.c_str(), other, 200, settingsFile.c_str()); // for trying it with another server
  server = other;
  readMine();
  readChoices();
  readTiles(false);
  focusFor = readNumber(L"focus", focusFor);
  restBreaks = readNumber(L"breaks", 0);
  restSmall = readNumber(L"small", 0);
  restEvery = std::clamp(readNumber(L"every", restEvery), 5, 60);
  restStop = std::clamp(readNumber(L"stop", restStop), 1, 5);
  readSounds();
  if (focusFor && (focusFor < 5 || focusFor > 120)) focusFor = 25;

  WNDCLASSW kind = {};
  kind.lpfnWndProc = handle;
  kind.hInstance = self;
  kind.hIcon = LoadIconW(self, MAKEINTRESOURCEW(1));
  kind.hCursor = LoadCursorW(nullptr, IDC_HAND);
  kind.lpszClassName = L"NearoDesk";
  RegisterClassW(&kind);
  WNDCLASSW quiet = {}, over = {}, form = {}, sheet_ = {}, edge = {};
  quiet.lpfnWndProc = handleNews; quiet.hInstance = self; quiet.lpszClassName = L"NearoNews";
  over.lpfnWndProc = handleCard; over.hInstance = self; over.lpszClassName = L"NearoCard";
  form.lpfnWndProc = handleAsking; form.hInstance = self; form.lpszClassName = L"NearoSignIn"; form.hIcon = kind.hIcon;
  form.hCursor = LoadCursorW(nullptr, IDC_ARROW); form.hbrBackground = GetSysColorBrush(COLOR_WINDOW);
  sheet_.lpfnWndProc = handlePanel; sheet_.hInstance = self; sheet_.lpszClassName = L"NearoPanel";
  edge.lpfnWndProc = handleTab; edge.hInstance = self; edge.lpszClassName = L"NearoTab"; edge.hCursor = kind.hCursor;
  RegisterClassW(&edge); RegisterClassW(&quiet); RegisterClassW(&over); RegisterClassW(&form); RegisterClassW(&sheet_);
  ears = CreateWindowExW(0, L"NearoNews", L"", 0, 0, 0, 0, 0, HWND_MESSAGE, nullptr, self, nullptr);
  deepest = CreateWindowExW(WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE, L"NearoNews", L"", WS_POPUP, 0, 0, 0, 0, nullptr, nullptr, self, nullptr);
  SetWindowPos(deepest, HWND_BOTTOM, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
  card = CreateWindowExW(WS_EX_TOPMOST | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE | WS_EX_LAYERED, L"NearoCard", L"", WS_POPUP, 0, 0, 10, 10, nullptr, nullptr, self, nullptr);
  bubble = CreateWindowExW(WS_EX_TOPMOST | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE | WS_EX_LAYERED, L"NearoCard", L"bubble", WS_POPUP, 0, 0, 10, 10, nullptr, nullptr, self, nullptr);
  panel = CreateWindowExW(WS_EX_TOPMOST | WS_EX_TOOLWINDOW | WS_EX_LAYERED, L"NearoPanel", L"Nearo", WS_POPUP, 0, 0, 10, 10, nullptr, nullptr, self, nullptr);
  wake = CreateEventW(nullptr, FALSE, FALSE, nullptr);
  tokenNow = readToken();
  tray.uFlags = NIF_ICON | NIF_MESSAGE | NIF_TIP;
  tray.uCallbackMessage = WM_APP;
  tray.hIcon = (HICON)LoadImageW(self, MAKEINTRESOURCEW(1), IMAGE_ICON, GetSystemMetrics(SM_CXSMICON), GetSystemMetrics(SM_CYSMICON), 0);
  wcscpy_s(tray.szTip, L"Nearo");
  taskbarMade = RegisterWindowMessageW(L"TaskbarCreated");
  show();
  countAgain();
  bool moved = settleIn();
  if (moved || wcsstr(line, L"--updated")) announce(moved ? T(L"在「開始」也找得到 Nearo 了 ✨") : T(L"已更新到新版 ✨"));
  SetTimer(ears, 1, 60000, [](HWND hwnd, UINT, UINT_PTR id, DWORD) { KillTimer(hwnd, id); forgetOld(); }); // it works, so the one before can go
  lookNow = CreateEventW(nullptr, FALSE, FALSE, nullptr);
  std::thread(keepLinked, selfId()).detach();
  std::thread(keepUpToDate).detach();
  mediaWake = CreateEventW(nullptr, FALSE, FALSE, nullptr);
  std::thread(keepMedia).detach();
  soundsChanged = CreateEventW(nullptr, FALSE, FALSE, nullptr);
  std::thread(keepSounding).detach();
  MSG message;
  while (GetMessageW(&message, nullptr, 0, 0) > 0) {
    if (asking && IsDialogMessageW(asking, &message)) continue;
    TranslateMessage(&message); DispatchMessageW(&message);
  }
  leaving = true;
  hangUp();
  ExitProcess((UINT)message.wParam); // the thread may still be waiting for the network
}
