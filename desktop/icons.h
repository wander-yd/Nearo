// A small icon over each head, all the time: what you both are doing. Just being here needs none, and clicks go
// through. While the mouse is on the room the friend's makes way for the bubble in card.h, which can be tapped.
#pragma once

static const float ICON_W = 27, ICON_H = 32.5f; // with the tail
static wstring iconDrawn; // what the next drawing shows
static bool iconThought = false;
static void layOutIcon(ID2D1RenderTarget *ink) {
  Pen pen = { ink };
  bubbleShape(pen, ICON_W, ICON_H - 8, iconThought);
  pen.emoji(iconDrawn, ICON_W / 2, (ICON_H - 8) / 2 - .5f, 17);
}
static wstring iconOver(int i, bool &thought) { // empty: none
  const Person &who = i == seat ? me : mate;
  thought = false;
  if (hidden || linked == SIGNED_OUT) return L"";
  if (i != seat) {
    if (cardShown && bubbleShown) return L"";
    if (!matePresent) { thought = true; return saidWhen().empty() ? L"" : iconOf(mate); }
  }
  return timerOf(who) == IDLE && who.status == L"here" ? L"" : iconOf(who);
}
static void hideIcon(Icon &one) {
  if (one.window && IsWindow(one.window)) ShowWindow(one.window, SW_HIDE);
  one.on = false;
}
static void showIcons() { // every 60 ms
  RECT r;
  GetWindowRect(window, &r);
  // The dots of an icon are as large as the room's, but a whole number of the screen's.
  const int dot = std::clamp((int)(double(r.right - r.left) / std::max(1, roomWidth) + .4), 1, 8);
  const float k = dot * DOTS / 17.f;
  const int w = (int)std::ceil(ICON_W * k), h = (int)std::ceil(ICON_H * k);
  wstring emoji[2];
  bool thought[2];
  POINT at[2] = {};
  for (int i = 0; i < 2; i++) {
    emoji[i] = iconOver(i, thought[i]);
    if (!emoji[i].empty() && (!IsWindowVisible(window) || !headOf(i, at[i]))) emoji[i].clear();
  }
  if (!emoji[0].empty() && !emoji[1].empty() && std::abs(at[0].y - at[1].y) < h) { // side by side, not one over the other
    const LONG push = (w + 2 - std::abs(at[0].x - at[1].x) + 1) / 2, way = at[0].x <= at[1].x ? push : -push;
    if (push > 0) { at[0].x -= way; at[1].x += way; }
  }
  LONG top = LONG_MAX;
  bool drew = false;
  for (int i = 0; i < 2; i++) {
    Icon &one = icons[i];
    if (emoji[i].empty()) { if (one.on) hideIcon(one); continue; }
    if (!one.window || !IsWindow(one.window) || GetWindow(one.window, GW_OWNER) != window) {
      if (one.window && IsWindow(one.window)) DestroyWindow(one.window);
      one = Icon();
      one.window = CreateWindowExW(WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE | WS_EX_LAYERED | WS_EX_TRANSPARENT, L"NearoNews", i ? L"icon 1" : L"icon 0", WS_POPUP, 0, 0, 10, 10, window, nullptr, GetModuleHandleW(nullptr), nullptr);
      if (!one.window) continue;
    }
    // Where the heads are comes a few times a second: glides along with someone who walks. Measured from the room, which can be dragged.
    const double x = at[i].x - r.left, y = at[i].y - r.top;
    const bool near_ = one.on && !plain && std::abs(x - one.x) + std::abs(y - one.y) > 1.5;
    one.x = near_ ? one.x + (x - one.x) * .35 : x;
    one.y = near_ ? one.y + (y - one.y) * .35 : y;
    const POINT corner = { r.left + (LONG)std::lround(one.x) - w / 2, r.top + (LONG)std::lround(one.y) - h };
    top = std::min(top, corner.y);
    const wstring now = emoji[i] + (thought[i] ? L"?" : L" ") + std::to_wstring(dot) + L" " + std::to_wstring(opacity);
    if (now != one.shown) {
      if (!openPaper()) continue;
      iconDrawn = emoji[i]; iconThought = thought[i];
      present(one.window, corner, ICON_W, ICON_H, layOutIcon, k, (BYTE)(opacity * 255 / 100));
      one.shown = now;
      drew = true;
    } else {
      RECT was;
      GetWindowRect(one.window, &was);
      if (was.left != corner.x || was.top != corner.y) SetWindowPos(one.window, nullptr, corner.x, corner.y, 0, 0, SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE | SWP_NOOWNERZORDER);
    }
    if (!one.on) { one.on = true; keepCompanyClose(); ShowWindow(one.window, SW_SHOWNOACTIVATE); }
  }
  iconsTop = top;
  if (drew && !cardShown) dropPaper();
  if (cloud || icons[0].on || icons[1].on) keepCompanyClose();
}
