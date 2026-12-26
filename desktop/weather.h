// The weather chosen in Nearo. The whole cabin has a window to see it in; over the other looks stands a small
// cloud with rain or snow, in the room's own pixels, as in android/.../FloatWeather.java.
#pragma once

struct Icon { HWND window = nullptr; wstring shown; double x = 0, y = 0; bool on = false; };
static Icon icons[2]; // over the heads, see icons.h
static HWND cloud; // on a window of its own that belongs to the room's, so it always stays just in front of it
static const char *cloudRows[] = { // edge, light, shade
  "..............eeeeee....................",
  "............eelllllleee.................",
  "...........ellllllllllle...eeeee........",
  "......eeeeellllllllllllleeellllle.......",
  "....eellllllllllllllllllllllllllleee....",
  "...elllllllllllllllllllllllllllllllle...",
  "..elllllllllllllllllllllllllllllllllle..",
  ".elllssllllllllssssllllllllssslllllllle.",
  ".essssssssssssssssssssssssssssssssssse..",
  "..eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee...",
};

static int dice(int n) {
  unsigned u = (unsigned)n;
  u = (u ^ 61 ^ u >> 16) * 9; u = (u ^ u >> 4) * 0x27d4eb2d;
  return (int)((u ^ u >> 15) & 0xffff);
}
static int groundAt(int x) { // the lowest pixel of the room at this place, or -1
  const int column = std::clamp(x * columns / roomWidth, 0, columns - 1);
  for (int row = rows - 1; row >= 0; row--) if (mask[(size_t)row * columns + column] == L'1') return (row + 1) * roomHeight / rows;
  return -1;
}
static std::vector<DWORD> drawWeather(int beat) {
  std::vector<DWORD> dots((size_t)roomWidth * roomHeight, 0);
  auto fill = [&](int x, int y, int w, int h, DWORD colour_) {
    for (int b = std::max(0, y); b < std::min(roomHeight, y + h); b++) for (int a = std::max(0, x); a < std::min(roomWidth, x + w); a++) dots[(size_t)b * roomWidth + a] = 0xff000000 | colour_;
  };
  const int wide = (int)strlen(cloudRows[0]), high = (int)std::size(cloudRows), times = roomWidth > 200 ? 3 : 2;
  const int left = (roomWidth - wide * times) / 2, under_ = high * times, way = std::max(1, roomHeight - under_ + 6);
  const bool snow = weather == L"snow";
  // Drops first, so that they come out from behind the cloud.
  for (int i = 0; i < (snow ? 16 : 20); i++) {
    const int fallen = beat * (snow ? 2 : 9) + dice(i) % way, trip = fallen / way, y = under_ - 6 + fallen % way;
    int x = left + 6 + dice(i * 31 + trip * 7) % (wide * times - 12);
    if (snow) x += dice(i + y / 8) % 3 - 1;
    const int ground = groundAt(x) - 2;
    if (y >= ground) continue;
    if (snow) { fill(x - 1, y - 1, 4, 4, 0x9fb4d6); fill(x, y, 2, 2, 0xffffff); }
    else fill(x, y, 1, std::min(6, ground - y), 0x5f94d0);
  }
  for (int row = 0; row < high; row++) for (int at = 0; at < wide; at++) if (char one = cloudRows[row][at]; one != '.')
    fill(left + at * times, row * times, times, times, one == 'e' ? 0x59627a : one == 's' ? 0xb4bfd2 : 0xe6ebf4);
  return dots;
}
// Just in front of the room, so that whatever covers the room covers the weather and the icons too.
static void keepCompanyClose(bool anew = false) { // anew: one was added, and the icons belong before the cloud
  static int waits = 0;
  std::vector<HWND> company;
  for (HWND one : { cloud, icons[0].window, icons[1].window }) if (one && IsWindow(one)) company.push_back(one);
  if (company.empty()) return;
  auto ours = [&](HWND one) { return std::find(company.begin(), company.end(), one) != company.end(); };
  const bool top = GetWindowLongPtrW(window, GWL_EXSTYLE) & WS_EX_TOPMOST;
  size_t close = 0;
  for (HWND next = GetWindow(window, GW_HWNDPREV); next && (ours(next) || !IsWindowVisible(next)); next = GetWindow(next, GW_HWNDPREV))
    if (ours(next) && top == bool(GetWindowLongPtrW(next, GWL_EXSTYLE) & WS_EX_TOPMOST)) close++;
  if (close == company.size() && !anew) { waits = 0; return; }
  if (waits++ % 8 && !anew) return; // not again and again, should something always come between
  const UINT only = SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_NOOWNERZORDER;
  if (top) for (HWND one : company) {
    SetWindowPos(one, HWND_TOPMOST, 0, 0, 0, 0, only);
    HWND next = GetWindow(window, GW_HWNDPREV);
    while (next && ours(next)) next = GetWindow(next, GW_HWNDPREV);
    if (next) SetWindowPos(one, next, 0, 0, 0, 0, only);
  } else {
    for (size_t i = company.size(); i--;) SetWindowPos(company[i], HWND_BOTTOM, 0, 0, 0, 0, only);
    SetWindowPos(window, HWND_BOTTOM, 0, 0, 0, 0, only);
  }
}
static void showWeather() { // every 60 ms
  static int beat = 0, ticks = 0;
  static wstring shown;
  if (!sky || weather == L"clear" || look == L"cabin" || hidden || !rows || roomWidth < 1 || !IsWindowVisible(window)) {
    if (cloud) { DestroyWindow(cloud); cloud = nullptr; }
    return;
  }
  if (!cloud || !IsWindow(cloud) || GetWindow(cloud, GW_OWNER) != window) {
    if (cloud && IsWindow(cloud)) DestroyWindow(cloud);
    cloud = CreateWindowExW(WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE | WS_EX_LAYERED | WS_EX_TRANSPARENT, L"NearoNews", L"weather", WS_POPUP, 0, 0, 10, 10, window, nullptr, GetModuleHandleW(nullptr), nullptr);
    shown.clear();
    if (!cloud) return;
  }
  if (!saver && ++ticks % 3 == 0) beat++; // in power saving it stands still, like everything else
  RECT r;
  GetWindowRect(window, &r);
  const int w = r.right - r.left, h = r.bottom - r.top;
  wstring now = weather;
  for (int n : { beat, (int)r.left, (int)r.top, w, h, opacity, roomWidth, roomHeight }) now += L" " + std::to_wstring(n);
  if (now == shown || w < 1 || h < 1) return;
  shown = now;
  BITMAPINFO info = {};
  info.bmiHeader = { sizeof info.bmiHeader, w, -h, 1, 32, BI_RGB };
  void *bits = nullptr;
  HDC screen = GetDC(nullptr), memory = CreateCompatibleDC(screen);
  if (HBITMAP bitmap = CreateDIBSection(screen, &info, DIB_RGB_COLORS, &bits, nullptr, 0)) {
    const std::vector<DWORD> from = drawWeather(beat);
    DWORD *to = (DWORD *)bits;
    for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) *to++ = from[(size_t)(y * roomHeight / h) * roomWidth + x * roomWidth / w];
    HGDIOBJ before = SelectObject(memory, bitmap);
    POINT zero = {}, at = { r.left, r.top };
    SIZE all = { w, h };
    BLENDFUNCTION blend = { AC_SRC_OVER, 0, (BYTE)(opacity * 255 / 100), AC_SRC_ALPHA };
    UpdateLayeredWindow(cloud, screen, &at, &all, memory, &zero, 0, &blend, ULW_ALPHA);
    SelectObject(memory, before);
    DeleteObject(bitmap);
  }
  DeleteDC(memory);
  ReleaseDC(nullptr, screen);
  if (!IsWindowVisible(cloud)) { ShowWindow(cloud, SW_SHOWNOACTIVATE); keepCompanyClose(true); }
}
