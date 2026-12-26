// Pushed into the left or right edge of the screen: with less than 80% in sight half of the room stays out, with less
// than 35% only a paper tab with what the friend is doing. A click brings the room back to where it was before; the
// mouse over the tab lets it peek out. The same as on the phone; the place itself is worked out in place().
#pragma once

static const float TAB_W = 38, TAB_H = 52;
static wstring tabDrawn; // the picture on it
static bool tabThought = false;

static void layOutTab(ID2D1RenderTarget *ink) { // the side at the edge of the screen has no corners
  Pen pen = { ink };
  pen.sheet(tuckSide > 0 ? D2D1::RectF(0, 0, TAB_W + 8, TAB_H - 2) : D2D1::RectF(-8, 0, TAB_W, TAB_H - 2), tabThought);
  pen.emoji(tabDrawn, TAB_W / 2 + tuckSide, TAB_H / 2 - 2, 28);
}
static void showTab() { // every 60 ms
  static wstring shown;
  const bool on = away() && !hidden && !gliding;
  if (!on) {
    if (tab_ && IsWindowVisible(tab_)) ShowWindow(tab_, SW_HIDE);
    shown.clear();
    return;
  }
  if (!tab_) tab_ = CreateWindowExW(WS_EX_TOPMOST | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE | WS_EX_LAYERED, L"NearoTab", L"Nearo", WS_POPUP, 0, 0, 10, 10, nullptr, nullptr, GetModuleHandleW(nullptr), nullptr);
  if (!tab_) return;
  const bool says = GetTickCount64() < saysUntil, left = !matePresent && linked != SIGNED_OUT;
  const wstring emoji = says ? tabSays : linked == SIGNED_OUT ? L"🏠" : left && saidWhen().empty() ? L"🐾" : iconOf(mate); // an animal keeps the seat
  RECT r;
  GetWindowRect(window, &r);
  const float k = cardScale();
  const int w = (int)std::ceil(TAB_W * k), h = (int)std::ceil(TAB_H * k);
  const POINT at = { tuckSide > 0 ? r.right - w : r.left, std::clamp<LONG>((r.top + r.bottom - h) / 2, tabWork.top, std::max<LONG>(tabWork.top, tabWork.bottom - h)) };
  wstring now = emoji + (left && !says ? L"?" : L" ");
  for (int n : { (int)at.x, (int)at.y, w, opacity, tuckSide }) now += std::to_wstring(n) + L" ";
  if (now != shown) {
    if (!openPaper()) return;
    tabDrawn = emoji; tabThought = left && !says;
    present(tab_, at, TAB_W, TAB_H, layOutTab, k, (BYTE)(std::max(opacity, 50) * 255 / 100));
    shown = now;
    if (!cardShown && !menuOpen) dropPaper();
  }
  const HWND deep = depth();
  if (!IsWindowVisible(tab_) || (deep == HWND_TOPMOST) != bool(GetWindowLongPtrW(tab_, GWL_EXSTYLE) & WS_EX_TOPMOST))
    SetWindowPos(tab_, deep, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_SHOWWINDOW);
}

static void keepTuck() { keep(L"tuck", tuck); keep(L"tuckSide", tuckSide); keep(L"tuckX", tuckX); keep(L"tuckY", tuckY); }
static void comeBack(bool slide) { // to the last place that was not at an edge
  if (tuck == FREE) return;
  tuck = FREE; peeking = false;
  keepTuck();
  place(slide);
  chooseSeats();
  refresh(); // everyone in their own seat again
}
static void letGo(POINT at) { // the room was dragged here
  RECT r;
  GetWindowRect(window, &r);
  int from = 0, to = columns - 1;
  auto empty = [&](int column) { for (int row = 0; row < rows; row++) if (mask[(size_t)row * columns + column] == L'1') return false; return true; };
  while (from < to && empty(from)) from++;
  while (to > from && empty(to)) to--;
  const double wide = r.right - r.left, left = rows ? r.left + wide * from / columns : r.left, end = rows ? r.left + wide * (to + 1) / columns : r.right;
  MONITORINFO info = { sizeof info };
  GetMonitorInfoW(MonitorFromPoint(at, MONITOR_DEFAULTTONEAREST), &info);
  const double seenRight = (info.rcWork.right - left) / (end - left), seenLeft = (end - info.rcWork.left) / (end - left), seen = std::min(seenRight, seenLeft);
  const int side = seenRight < seenLeft ? 1 : -1;
  peeking = false;
  if (seen < .8 && endsHere(info, side, r)) {
    tuck = seen < .35 ? TAB : HALF;
    tuckSide = side;
    tuckX = side > 0 ? info.rcWork.right - 10 : info.rcWork.left + 10;
    tuckY = (r.top + r.bottom) / 2;
    place(true);
    tuckY = glideTo.y + (r.bottom - r.top) / 2; // where it came to rest
    keepTuck();
  } else {
    tuck = FREE;
    keepTuck();
    rememberPlace();
  }
  chooseSeats();
  refresh();
}
static void watchTab() { // every 60 ms: peeks out while the mouse is there
  static ULONGLONG cameAt = 0, leftAt_ = 0;
  if (tuck != TAB || hidden || gliding || GetCapture() == window || GetCapture() == tab_) { cameAt = leftAt_ = 0; return; }
  const ULONGLONG now = GetTickCount64();
  POINT at;
  RECT r;
  GetCursorPos(&at);
  if (!peeking) {
    if (!tab_ || !IsWindowVisible(tab_) || menuOpen || WindowFromPoint(at) != tab_) { cameAt = 0; return; }
    if (!cameAt) cameAt = now;
    if (now - cameAt < 250) return;
  } else {
    GetWindowRect(window, &r);
    InflateRect(&r, 12, 12);
    if (PtInRect(&r, at) || hovering || menuOpen) { leftAt_ = 0; return; }
    if (!leftAt_) leftAt_ = now;
    if (now - leftAt_ < 400) return;
  }
  cameAt = leftAt_ = 0;
  peeking = !peeking;
  place(true);
}

// The room follows the mouse. The mouse itself stops at the edge of the screen, so what it is pushed further is counted
// apart: without that a room that was taken by its middle could never be pushed in all the way.
static POINT pressed;
static RECT pressedAt;
static int beyond = 0;
static void hearPush(bool on) {
  RAWINPUTDEVICE mouse = { 1, 2, on ? RIDEV_INPUTSINK : (DWORD)RIDEV_REMOVE, on ? window : nullptr };
  RegisterRawInputDevices(&mouse, 1, sizeof mouse);
  if (on) beyond = 0;
}
static void drag() {
  POINT at;
  GetCursorPos(&at);
  SetWindowPos(window, nullptr, pressedAt.left + at.x - pressed.x + beyond, pressedAt.top + at.y - pressed.y, 0, 0, SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE);
}
static void pushed(HRAWINPUT which) {
  RAWINPUT one;
  UINT size_ = sizeof one;
  if (GetRawInputData(which, RID_INPUT, &one, &size_, sizeof(RAWINPUTHEADER)) == (UINT)-1 || one.header.dwType != RIM_TYPEMOUSE || one.data.mouse.usFlags & MOUSE_MOVE_ABSOLUTE) return;
  const int by = one.data.mouse.lLastX, was = beyond;
  if (!by || GetCapture() != window || locked) return;
  POINT at;
  GetCursorPos(&at);
  const int most = pressedAt.right - pressedAt.left;
  const bool right_ = !MonitorFromPoint({ at.x + 2, at.y }, MONITOR_DEFAULTTONULL), left = !MonitorFromPoint({ at.x - 2, at.y }, MONITOR_DEFAULTTONULL);
  if (beyond > 0 || (!beyond && right_ && by > 0)) beyond = std::clamp(beyond + by, 0, most);
  else if (beyond < 0 || (left && by < 0)) beyond = std::clamp(beyond + by, -most, 0);
  if (beyond != was) drag();
}
static LRESULT CALLBACK handleTab(HWND hwnd, UINT message, WPARAM w, LPARAM l) {
  switch (message) {
    case WM_MOUSEACTIVATE: return MA_NOACTIVATE;
    case WM_LBUTTONDOWN: closePanel(); GetCursorPos(&pressed); SetCapture(hwnd); return 0;
    case WM_MOUSEMOVE: {
      POINT at;
      GetCursorPos(&at);
      if (GetCapture() != hwnd || locked || std::abs(at.x - pressed.x) + std::abs(at.y - pressed.y) < 8) return 0;
      // Out it comes, held by the side that faces the screen, and the drag goes on as one of the room itself.
      RECT r;
      GetWindowRect(window, &r);
      const int wide = r.right - r.left, part = wide / 10, x = tuckSide > 0 ? at.x - part : at.x - wide + part;
      peeking = true;
      ReleaseCapture();
      showRoom();
      SetWindowPos(window, nullptr, x, r.top, 0, 0, SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE);
      GetWindowRect(window, &pressedAt);
      pressed = at;
      SetCapture(window);
      hearPush(true);
      return 0;
    }
    case WM_LBUTTONUP: if (GetCapture() == hwnd) { ReleaseCapture(); comeBack(true); } return 0;
    case WM_RBUTTONUP: openPanel(false); return 0;
  }
  return DefWindowProcW(hwnd, message, w, l);
}
