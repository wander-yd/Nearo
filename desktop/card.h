// The small card over the room: who is doing what, the timer, waves and statuses. It shows while the
// mouse is on the room, and for a moment by itself when something happens. Drawn here and not in the
// page, so that it works in power saving too.
#pragma once
#include <d2d1.h>
#include <d2d1helper.h>
#include <dwrite.h>

static HWND card;
static bool cardShown = false, hovering = false;
static wstring news;             // what just happened
static ULONGLONG newsUntil = 0;
static int under = 0;            // the button under the mouse
static ULONGLONG wavedAt = 0;

enum { NOTHING, WAVE, HEART, TIMER, HOME_PAGE, SIGN_IN, OWN_STATUS, STATUS_1 }; // STATUS_1 + n: the nth status
struct Button { int id; D2D1_RECT_F at; };
static std::vector<Button> buttons;
static float cardWidth = 0, cardHeight = 0; // at 96 dots per inch
static ComPtr<ID2D1Factory> paper;
static ComPtr<IDWriteFactory> letters;

static void press(int id); // in main.cpp

static D2D1_COLOR_F colour(UINT32 rgb, float solid = 1) { return D2D1::ColorF(rgb, solid); }

// Says where everything goes, and draws it when `ink` is there.
struct Pen {
  ID2D1RenderTarget *ink;
  void text(const wstring &words, D2D1_RECT_F at, float size, UINT32 rgb, bool centre = false, bool bold = false, float solid = 1) const {
    if (!ink || words.empty()) return;
    ComPtr<IDWriteTextFormat> format;
    ComPtr<IDWriteInlineObject> dots;
    ComPtr<ID2D1SolidColorBrush> brush;
    letters->CreateTextFormat(L"Microsoft JhengHei UI", nullptr, bold ? DWRITE_FONT_WEIGHT_BOLD : DWRITE_FONT_WEIGHT_NORMAL, DWRITE_FONT_STYLE_NORMAL, DWRITE_FONT_STRETCH_NORMAL, size, L"zh-Hant", &format);
    if (!format) return;
    format->SetWordWrapping(DWRITE_WORD_WRAPPING_NO_WRAP);
    format->SetParagraphAlignment(DWRITE_PARAGRAPH_ALIGNMENT_CENTER);
    if (centre) format->SetTextAlignment(DWRITE_TEXT_ALIGNMENT_CENTER);
    DWRITE_TRIMMING trimming = { DWRITE_TRIMMING_GRANULARITY_CHARACTER, 0, 0 };
    if (SUCCEEDED(letters->CreateEllipsisTrimmingSign(format.Get(), &dots))) format->SetTrimming(&trimming, dots.Get());
    ink->CreateSolidColorBrush(colour(rgb, solid), &brush);
    ink->DrawText(words.c_str(), (UINT32)words.size(), format.Get(), at, brush.Get(), D2D1_DRAW_TEXT_OPTIONS_CLIP | D2D1_DRAW_TEXT_OPTIONS_ENABLE_COLOR_FONT);
  }
  void box(D2D1_RECT_F at, float round, UINT32 rgb, float solid = 1) const {
    if (!ink) return;
    ComPtr<ID2D1SolidColorBrush> brush;
    ink->CreateSolidColorBrush(colour(rgb, solid), &brush);
    ink->FillRoundedRectangle(D2D1::RoundedRect(at, round, round), brush.Get());
  }
  void button(int id, D2D1_RECT_F at, const wstring &label, float size, bool on = false, bool main = false, bool off = false) const {
    if (!off) buttons.push_back({ id, at });
    if (main) box(at, 9, under == id ? 0xf0b878 : 0xe0a066);
    else if (on || under == id) box(at, 9, 0xf5e8d5, on ? .24f : .13f);
    text(label, at, size, main ? 0x251b15 : 0xf5e8d5, true, main, off ? .35f : 1);
  }
};

static bool telling() { return !news.empty() && GetTickCount64() < newsUntil; }
static void layOut(ID2D1RenderTarget *ink) {
  Pen pen = { ink };
  const float W = 268, P = 12;
  float y = P;
  buttons.clear();
  auto back = [&](float height) { cardWidth = W; cardHeight = height; pen.box(D2D1::RectF(0, 0, W, height), 14, 0x251b15, .95f); };
  auto row = [&](float left, float right, float height) { return D2D1::RectF(left, y, right, y + height); };
  if (!hovering && telling()) { // only the news
    back(46);
    pen.text(news, D2D1::RectF(P, 0, W - P, 46), 15, 0xf5e8d5, true, true);
    return;
  }
  if (linked == SIGNED_OUT) {
    back(92);
    pen.text(L"還沒有登入", row(P, W - P, 24), 13, 0xf5e8d5, true);
    y += 32;
    pen.button(SIGN_IN, row(P, W - P, 36), L"用 8 位登入碼登入", 14, false, true);
    return;
  }
  bool both = matePresent && mate.online, ready = linked == ONLINE;
  Timer mine = timerOf(me.end);
  back(telling() ? 188.f : 160.f);
  if (telling()) { pen.text(news, row(P, W - P, 22), 13, 0xf0b878, true, true); y += 28; }

  // the two of you
  wstring theirs = !ready ? (linked == ELSEWHERE ? L"在另一台電腦開著" : L"連線中…") : matePresent ? doing(mate) : L"離線";
  if (ready && !matePresent && mateLeft) {
    wstring said = mate.status == L"custom" ? L"說「" + mate.emoji + mate.words + L"」" : statusNamed(mate.status).said;
    if (!said.empty()) {
      FILETIME t;
      SYSTEMTIME utc, here;
      ULONGLONG ticks = (ULONGLONG)(leftAt - clockOff + 11644473600000LL) * 10000;
      t.dwLowDateTime = (DWORD)ticks; t.dwHighDateTime = (DWORD)(ticks >> 32);
      FileTimeToSystemTime(&t, &utc);
      SystemTimeToTzSpecificLocalTime(nullptr, &utc, &here);
      wchar_t at[8];
      swprintf_s(at, L"%02d:%02d", here.wHour, here.wMinute);
      theirs += L" · " + said + L" · " + at;
    }
  }
  pen.text(mateName() + L"　" + theirs, row(P, both ? W - P - 66 : W - P, 28), 13, 0xf5e8d5);
  if (both) {
    bool resting = GetTickCount64() - wavedAt < 3000;
    pen.button(WAVE, row(W - P - 62, W - P - 32, 28), L"👋", 16, false, false, resting);
    pen.button(HEART, row(W - P - 30, W - P, 28), L"❤️", 16, false, false, resting);
  }
  y += 30;
  wstring own = doing(me);
  if (under == OWN_STATUS) own = me.emoji + L" " + (me.words.empty() ? L"自己寫的" : me.words); // the name of what the mouse is on
  else if (under >= STATUS_1) own = wstring(statuses[under - STATUS_1].emoji) + L" " + statuses[under - STATUS_1].name;
  pen.text(L"你　" + own, row(P, W - P, 24), 13, 0xf5e8d5, false, false, under >= OWN_STATUS ? .7f : 1);
  y += 28;

  // what you are doing
  int count = 8 + !me.emoji.empty();
  float step = (W - 2 * P) / count;
  for (int i = 0; i < count; i++) {
    bool ownOne = i == 8;
    pen.button(ownOne ? (int)OWN_STATUS : STATUS_1 + i, row(P + i * step + 1, P + (i + 1) * step - 1, 28), ownOne ? me.emoji : statuses[i].emoji, 16,
      mine == IDLE && me.status == (ownOne ? L"custom" : statuses[i].kind));
  }
  y += 36;
  pen.button(TIMER, row(P, W - P - 98, 34), mine == FOCUSING ? L"結束專注" : mine == RESTING ? L"提早開始專注" : L"開始專注", 14, false, mine != FOCUSING);
  if (mine == FOCUSING && under != TIMER) pen.box(row(P, W - P - 98, 34), 9, 0xf5e8d5, .13f);
  pen.button(HOME_PAGE, row(W - P - 92, W - P, 34), L"打開 Nearo", 13);
}

static float cardScale() { return GetDpiForWindow(window) / 96.0f; }
static RECT roomDrawn(); // in main.cpp: where the room is, without the empty edges
static bool openPaper() {
  if (!paper) {
    D2D1CreateFactory(D2D1_FACTORY_TYPE_SINGLE_THREADED, paper.GetAddressOf());
    DWriteCreateFactory(DWRITE_FACTORY_TYPE_SHARED, __uuidof(IDWriteFactory), (IUnknown **)letters.GetAddressOf());
  }
  return paper && letters;
}
// Puts a drawing on a see-through window; its size is given as on a screen at 100%.
static void present(HWND hwnd, POINT at, float width, float height, void (*draw)(ID2D1RenderTarget *)) {
  float k = cardScale();
  int w = (int)std::ceil(width * k), h = (int)std::ceil(height * k);
  BITMAPINFO bits = {};
  bits.bmiHeader = { sizeof bits.bmiHeader, w, -h, 1, 32, BI_RGB };
  void *pixels = nullptr;
  HDC screen = GetDC(nullptr), memory = CreateCompatibleDC(screen);
  HBITMAP bitmap = CreateDIBSection(screen, &bits, DIB_RGB_COLORS, &pixels, nullptr, 0);
  if (bitmap) {
    HGDIOBJ before = SelectObject(memory, bitmap);
    ComPtr<ID2D1DCRenderTarget> ink;
    D2D1_RENDER_TARGET_PROPERTIES how = D2D1::RenderTargetProperties(D2D1_RENDER_TARGET_TYPE_SOFTWARE, D2D1::PixelFormat(DXGI_FORMAT_B8G8R8A8_UNORM, D2D1_ALPHA_MODE_PREMULTIPLIED), 96 * k, 96 * k);
    RECT all = { 0, 0, w, h };
    if (SUCCEEDED(paper->CreateDCRenderTarget(&how, &ink)) && SUCCEEDED(ink->BindDC(memory, &all))) {
      ink->SetTextAntialiasMode(D2D1_TEXT_ANTIALIAS_MODE_GRAYSCALE);
      ink->BeginDraw();
      ink->Clear(D2D1::ColorF(0, 0, 0, 0));
      draw(ink.Get());
      ink->EndDraw();
      GdiFlush();
      SIZE size_ = { w, h };
      POINT zero = {};
      BLENDFUNCTION blend = { AC_SRC_OVER, 0, 255, AC_SRC_ALPHA };
      UpdateLayeredWindow(hwnd, screen, &at, &size_, memory, &zero, 0, &blend, ULW_ALPHA);
    }
    SelectObject(memory, before);
    DeleteObject(bitmap);
  }
  DeleteDC(memory);
  ReleaseDC(nullptr, screen);
}
static void drawCard() {
  if (!cardShown || !openPaper()) return;
  layOut(nullptr);
  float k = cardScale();
  int w = (int)std::ceil(cardWidth * k), h = (int)std::ceil(cardHeight * k);
  RECT room = roomDrawn();
  MONITORINFO info = { sizeof info };
  GetMonitorInfoW(MonitorFromRect(&room, MONITOR_DEFAULTTONEAREST), &info);
  POINT at = { std::clamp<LONG>((room.left + room.right - w) / 2, info.rcWork.left + 4, std::max<LONG>(info.rcWork.left + 4, info.rcWork.right - w - 4)), room.top - h - 4 };
  if (at.y < info.rcWork.top + 4) at.y = info.rcWork.top + 4; // no space above: over the room
  present(card, at, cardWidth, cardHeight, layOut);
}
static void showCard(bool on) {
  if (on && !cardShown) {
    cardShown = true;
    drawCard();
    SetWindowPos(card, HWND_TOPMOST, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_SHOWWINDOW);
  } else if (!on && cardShown) {
    cardShown = false; under = 0;
    ShowWindow(card, SW_HIDE);
    paper.Reset(); letters.Reset(); // memory that is only needed while it shows
  }
}
static void announce(const wstring &what) { news = what; newsUntil = GetTickCount64() + 6000; if (cardShown) drawCard(); }

static int buttonAt(LPARAM l) {
  float k = cardScale(), x = GET_X_LPARAM(l) / k, y = GET_Y_LPARAM(l) / k;
  for (auto &one : buttons) if (x >= one.at.left && x < one.at.right && y >= one.at.top && y < one.at.bottom) return one.id;
  return 0;
}
static LRESULT CALLBACK handleCard(HWND hwnd, UINT message, WPARAM w, LPARAM l) {
  switch (message) {
    case WM_MOUSEACTIVATE: return MA_NOACTIVATE;
    case WM_SETCURSOR: SetCursor(LoadCursorW(nullptr, under ? IDC_HAND : IDC_ARROW)); return TRUE;
    case WM_MOUSEMOVE: {
      int now = buttonAt(l);
      if (now != under) { under = now; drawCard(); }
      TRACKMOUSEEVENT leave = { sizeof leave, TME_LEAVE, hwnd, 0 };
      TrackMouseEvent(&leave);
      return 0;
    }
    case WM_MOUSELEAVE: if (under) { under = 0; drawCard(); } return 0;
    case WM_LBUTTONUP: if (int id = buttonAt(l)) press(id); return 0;
  }
  return DefWindowProcW(hwnd, message, w, l);
}

// ---- signing in
static HWND asking, digitsBox, answerLine, goButton;
static HFONT askingFont;
static void askForCode();
static LRESULT CALLBACK handleAsking(HWND hwnd, UINT message, WPARAM w, LPARAM l) {
  switch (message) {
    case WM_COMMAND:
      if (LOWORD(w) == IDCANCEL) { DestroyWindow(hwnd); return 0; }
      if (LOWORD(w) == 5) { press(HOME_PAGE); return 0; }
      if (LOWORD(w) == IDOK) {
        wchar_t typed[32];
        wstring digits;
        GetWindowTextW(digitsBox, typed, 32);
        for (wchar_t *c = typed; *c; c++) if (*c >= L'0' && *c <= L'9') digits += *c;
        if (digits.size() != 8) { SetWindowTextW(answerLine, L"登入碼是 8 個數字。"); return 0; }
        SetWindowTextW(answerLine, L"正在連接…");
        EnableWindow(goButton, FALSE);
        claim(digits);
        return 0;
      }
      break;
    case WM_CTLCOLORSTATIC: SetBkMode((HDC)w, TRANSPARENT); return (LRESULT)GetSysColorBrush(COLOR_WINDOW);
    case WM_CLOSE: DestroyWindow(hwnd); return 0;
    case WM_DESTROY: asking = nullptr; DeleteObject(askingFont); return 0;
  }
  return DefWindowProcW(hwnd, message, w, l);
}
static void askForCode() {
  if (asking) { SetForegroundWindow(asking); return; }
  int dpi = (int)GetDpiForSystem();
  auto px = [&](int n) { return MulDiv(n, dpi, 96); };
  RECT r = { 0, 0, px(380), px(196) };
  DWORD style = WS_POPUP | WS_CAPTION | WS_SYSMENU;
  AdjustWindowRectExForDpi(&r, style, FALSE, WS_EX_TOPMOST, dpi);
  int w = r.right - r.left, h = r.bottom - r.top;
  RECT work;
  SystemParametersInfoW(SPI_GETWORKAREA, 0, &work, 0);
  HINSTANCE self = GetModuleHandleW(nullptr);
  asking = CreateWindowExW(WS_EX_TOPMOST, L"NearoSignIn", L"登入 Nearo", style, (work.left + work.right - w) / 2, (work.top + work.bottom - h) / 2, w, h, nullptr, nullptr, self, nullptr);
  askingFont = CreateFontW(-px(14), 0, 0, 0, FW_NORMAL, 0, 0, 0, DEFAULT_CHARSET, 0, 0, CLEARTYPE_QUALITY, 0, L"Microsoft JhengHei UI");
  auto add = [&](const wchar_t *kind, const wchar_t *text, DWORD more, int id, int x, int y, int wide_, int high) {
    HWND made = CreateWindowExW(wcscmp(kind, L"EDIT") ? 0 : WS_EX_CLIENTEDGE, kind, text, WS_CHILD | WS_VISIBLE | more, px(x), px(y), px(wide_), px(high), asking, (HMENU)(INT_PTR)id, self, nullptr);
    SendMessageW(made, WM_SETFONT, (WPARAM)askingFont, TRUE);
    return made;
  };
  add(L"STATIC", L"在 Nearo 按：設定 › 登入方式 › 連接其他裝置\n把那裡的 8 位登入碼打在這裡。", 0, 0, 20, 16, 340, 44);
  digitsBox = add(L"EDIT", L"", WS_TABSTOP | ES_CENTER | ES_AUTOHSCROLL, 3, 20, 70, 340, 30);
  SendMessageW(digitsBox, EM_SETLIMITTEXT, 12, 0);
  answerLine = add(L"STATIC", L"", SS_CENTER, 4, 20, 108, 340, 24);
  add(L"BUTTON", L"打開 Nearo", WS_TABSTOP, 5, 20, 144, 164, 34);
  goButton = add(L"BUTTON", L"連接", WS_TABSTOP | BS_DEFPUSHBUTTON, IDOK, 196, 144, 164, 34);
  ShowWindow(asking, SW_SHOW);
  SetForegroundWindow(asking);
  SetFocus(digitsBox);
}
static void answered(int status) { // what the server said about the digits
  if (!asking) return;
  if (status == 200) { DestroyWindow(asking); return; }
  EnableWindow(goButton, TRUE);
  SetWindowTextW(answerLine, status == 404 || status == 400 ? L"登入碼不正確或已過期。" : status == 409 ? L"這是配對碼，不是登入碼。" : status == 429 ? L"試太多次了，請 10 分鐘後再試。" : L"暫時連不上 Nearo，請再試一次。");
  SetFocus(digitsBox);
  SendMessageW(digitsBox, EM_SETSEL, 0, -1);
}
