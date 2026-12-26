// What the mouse opens over the room: a strip of paper with your status (it opens the panel), the focus and the way to
// Nearo, and a bubble over the friend's head. A tap on the friend shows the wave and the heart. News
// shows for a moment by itself. Drawn here and not in the page, so that it works in power saving too.
#pragma once
#include <d2d1.h>
#include <d2d1helper.h>
#include <dwrite.h>
#include <map>
#include "lines.h"

static HWND card, bubble;
static bool cardShown = false, bubbleShown = false, hovering = false;
static wstring news;             // what just happened
static ULONGLONG newsUntil = 0;
static int under = 0;            // the button under the mouse
static ULONGLONG wavedAt = 0;
static int focusFor = 25;        // minutes; 0 counts up. Kept in the settings
static enum { CLOSED, TIMES, MATE } opened = CLOSED;

enum { NOTHING, WAVE, HEART, TIMER, HOME_PAGE, SIGN_IN, PICK_STATUS, PICK_TIME, SHORT_FOCUS, LONG_FOCUS, OPEN_FOCUS, LESS_TIME, MORE_TIME, TAP_MATE };
struct Button { int id; D2D1_RECT_F at; };
static std::vector<Button> buttons, bubbleButtons;
static float cardWidth = 0, cardHeight = 0, bubbleWidth = 0, bubbleHeight = 0; // at 96 dots per inch
static ComPtr<ID2D1Factory> paper;
static ComPtr<IDWriteFactory> letters;

static void press(int id); // in main.cpp
static bool canUndo();     // in main.cpp: a focus was stopped a moment ago

static D2D1_COLOR_F colour(UINT32 rgb, float solid = 1) { return D2D1::ColorF(rgb, solid); }

// An emoji drawn small and shown larger, so that it has pixels like the room (as in public/bubbles.js).
static const int DOTS = 14;
static ComPtr<IWICBitmap> large; // where each is drawn, with its font: kept while the card shows, as making them is slow
static ComPtr<ID2D1RenderTarget> largeInk;
static ComPtr<IDWriteTextFormat> largeFont;
static const std::vector<DWORD> &dotsOf(const wstring &emoji) {
  static std::map<wstring, std::vector<DWORD>> drawn;
  auto &dots = drawn[emoji];
  if (!dots.empty()) return dots;
  if (emoji == L"💬") { // the font's own is a pale blob on paper
    const char *rows[] = { "..............", ".############.", "#oooooooooooo#", "#oooooooooooo#", "#oooooooooooo#", "#oo##o##o##oo#", "#oo##o##o##oo#", "#oooooooooooo#", "#oooooooooooo#", ".####ooo#####.", "....#oo#......", "....#o#.......", "....##........", ".............." };
    for (auto row : rows) for (int x = 0; x < DOTS; x++) dots.push_back(row[x] == '#' ? 0xff4a3240 : row[x] == 'o' ? 0xfffffaf0 : 0);
    return dots;
  }
  const int FINE = 4, SIDE = DOTS * FINE;
  ComPtr<IWICImagingFactory> factory;
  ComPtr<ID2D1SolidColorBrush> brush;
  std::vector<BYTE> from((size_t)SIDE * SIDE * 4);
  dots.assign((size_t)DOTS * DOTS, 0);
  if (!largeFont && (FAILED(CoCreateInstance(CLSID_WICImagingFactory, nullptr, CLSCTX_INPROC_SERVER, IID_PPV_ARGS(&factory)))
    || FAILED(factory->CreateBitmap(SIDE, SIDE, GUID_WICPixelFormat32bppPBGRA, WICBitmapCacheOnLoad, &large))
    || FAILED(paper->CreateWicBitmapRenderTarget(large.Get(), D2D1::RenderTargetProperties(D2D1_RENDER_TARGET_TYPE_SOFTWARE, D2D1::PixelFormat(DXGI_FORMAT_B8G8R8A8_UNORM, D2D1_ALPHA_MODE_PREMULTIPLIED), 96, 96), &largeInk))
    || FAILED(letters->CreateTextFormat(L"Segoe UI Emoji", nullptr, DWRITE_FONT_WEIGHT_NORMAL, DWRITE_FONT_STYLE_NORMAL, DWRITE_FONT_STRETCH_NORMAL, 43, L"zh-Hant", &largeFont)))) { largeFont.Reset(); return dots; }
  ID2D1RenderTarget *ink = largeInk.Get();
  largeFont->SetTextAlignment(DWRITE_TEXT_ALIGNMENT_CENTER);
  largeFont->SetParagraphAlignment(DWRITE_PARAGRAPH_ALIGNMENT_CENTER);
  largeFont->SetWordWrapping(DWRITE_WORD_WRAPPING_NO_WRAP);
  ink->CreateSolidColorBrush(colour(0x3a2730), &brush);
  ink->SetTextAntialiasMode(D2D1_TEXT_ANTIALIAS_MODE_GRAYSCALE);
  ink->BeginDraw();
  ink->Clear(D2D1::ColorF(0, 0, 0, 0));
  ink->DrawText(emoji.c_str(), (UINT32)emoji.size(), largeFont.Get(), D2D1::RectF(0, 0, (float)SIDE, (float)SIDE), brush.Get(), D2D1_DRAW_TEXT_OPTIONS_ENABLE_COLOR_FONT);
  if (FAILED(ink->EndDraw()) || FAILED(large->CopyPixels(nullptr, SIDE * 4, (UINT)from.size(), from.data()))) return dots;
  for (int y = 0; y < DOTS; y++) for (int x = 0; x < DOTS; x++) {
    int sum[4] = {};
    for (int i = 0; i < FINE * FINE; i++) for (int c = 0; c < 4; c++) sum[c] += from[(((size_t)y * FINE + i / FINE) * SIDE + x * FINE + i % FINE) * 4 + c];
    if (sum[3] < 110 * FINE * FINE) continue; // no soft edges
    DWORD dot = 0xff000000;
    for (int c = 0; c < 3; c++) dot |= (DWORD)std::min(255, sum[c] * 255 / sum[3]) << (8 * c);
    dots[(size_t)y * DOTS + x] = dot;
  }
  return dots;
}

static const UINT32 INK = 0x3a2730, EDGE = 0x4a3240, PAPER = 0xf3dfb8, SHADE = 0xd9bd8c;

// Says where everything goes, and draws it when `ink` is there.
struct Pen {
  ID2D1RenderTarget *ink;
  static ComPtr<IDWriteTextFormat> font(float size, bool bold) {
    ComPtr<IDWriteTextFormat> format;
    letters->CreateTextFormat(L"Microsoft JhengHei UI", nullptr, bold ? DWRITE_FONT_WEIGHT_BOLD : DWRITE_FONT_WEIGHT_NORMAL, DWRITE_FONT_STYLE_NORMAL, DWRITE_FONT_STRETCH_NORMAL, size, L"zh-Hant", &format);
    if (format) format->SetWordWrapping(DWRITE_WORD_WRAPPING_NO_WRAP);
    return format;
  }
  static float wide(const wstring &words, float size, bool bold = true) {
    ComPtr<IDWriteTextFormat> format = font(size, bold);
    ComPtr<IDWriteTextLayout> line;
    DWRITE_TEXT_METRICS all = {};
    if (!format || FAILED(letters->CreateTextLayout(words.c_str(), (UINT32)words.size(), format.Get(), 2000, 100, &line))) return 0;
    line->GetMetrics(&all);
    return std::ceil(all.widthIncludingTrailingWhitespace) + 1;
  }
  void text(const wstring &words, D2D1_RECT_F at, float size, UINT32 rgb, bool centre = false, bool bold = false, float solid = 1) const {
    if (!ink || words.empty()) return;
    ComPtr<IDWriteTextFormat> format = font(size, bold);
    ComPtr<IDWriteInlineObject> dots;
    ComPtr<ID2D1SolidColorBrush> brush;
    if (!format) return;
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
  void shape(std::initializer_list<D2D1_POINT_2F> corners, UINT32 rgb) const {
    if (!ink) return;
    ComPtr<ID2D1PathGeometry> path;
    ComPtr<ID2D1GeometrySink> into;
    ComPtr<ID2D1SolidColorBrush> brush;
    if (FAILED(::paper->CreatePathGeometry(&path)) || FAILED(path->Open(&into))) return;
    into->BeginFigure(*corners.begin(), D2D1_FIGURE_BEGIN_FILLED);
    into->AddLines(corners.begin() + 1, (UINT32)corners.size() - 1);
    into->EndFigure(D2D1_FIGURE_END_CLOSED);
    into->Close();
    ink->CreateSolidColorBrush(colour(rgb), &brush);
    ink->FillGeometry(path.Get(), brush.Get());
  }
  // Stepped corners, like the bubbles in the room.
  void step(D2D1_RECT_F at, UINT32 rgb, float solid = 1) const {
    if (!ink) return;
    float k, same;
    ink->GetDpi(&k, &same);
    k /= 96;
    auto snap = [&](float n) { return std::round(n * k) / k; }; // whole pixels of the screen
    const float u = std::max(1.f, std::round(1.5f * k)) / k, l = snap(at.left), t = snap(at.top), r = snap(at.right), b = snap(at.bottom);
    ComPtr<ID2D1SolidColorBrush> brush;
    ink->CreateSolidColorBrush(colour(rgb, solid), &brush);
    ink->SetAntialiasMode(D2D1_ANTIALIAS_MODE_ALIASED);
    ink->FillRectangle(D2D1::RectF(l + 2 * u, t, r - 2 * u, t + u), brush.Get());
    ink->FillRectangle(D2D1::RectF(l + u, t + u, r - u, t + 2 * u), brush.Get());
    ink->FillRectangle(D2D1::RectF(l, t + 2 * u, r, b - 2 * u), brush.Get());
    ink->FillRectangle(D2D1::RectF(l + u, b - 2 * u, r - u, b - u), brush.Get());
    ink->FillRectangle(D2D1::RectF(l + 2 * u, b - u, r - 2 * u, b), brush.Get());
    ink->SetAntialiasMode(D2D1_ANTIALIAS_MODE_PER_PRIMITIVE);
  }
  void thick(D2D1_RECT_F at, UINT32 rgb, UINT32 below, float edge = 2) const { // with a darker lower edge
    if (!ink) return;
    step(at, below);
    ink->PushAxisAlignedClip(D2D1::RectF(at.left, at.top, at.right, at.bottom - edge), D2D1_ANTIALIAS_MODE_ALIASED);
    step(at, rgb);
    ink->PopAxisAlignedClip();
  }
  void sheet(D2D1_RECT_F at, bool thought = false) const {
    step(D2D1::RectF(at.left, at.top + 2, at.right, at.bottom + 2), 0, .25f);
    step(at, EDGE);
    thick(D2D1::RectF(at.left + 2, at.top + 2, at.right - 2, at.bottom - 2), thought ? 0xcfc3c6 : PAPER, thought ? 0xb3a5ab : SHADE);
  }
  void emoji(const wstring &which, float x, float y, float about = 20) const { // x, y: its middle
    if (!ink || which.empty()) return;
    float k, same;
    ink->GetDpi(&k, &same);
    k /= 96;
    float side = std::max(1.f, std::floor(about * k / DOTS + .6f)) * DOTS / k, left = std::round((x - side / 2) * k) / k, top = std::round((y - side / 2) * k) / k;
    ComPtr<ID2D1Bitmap> picture;
    if (SUCCEEDED(ink->CreateBitmap(D2D1::SizeU(DOTS, DOTS), dotsOf(which).data(), DOTS * 4, D2D1::BitmapProperties(D2D1::PixelFormat(DXGI_FORMAT_B8G8R8A8_UNORM, D2D1_ALPHA_MODE_PREMULTIPLIED)), &picture)))
      ink->DrawBitmap(picture.Get(), D2D1::RectF(left, top, left + side, top + side), 1, D2D1_BITMAP_INTERPOLATION_MODE_NEAREST_NEIGHBOR);
  }
  enum Kind { PLAIN, LIGHT, MAIN };
  void tile(int id, D2D1_RECT_F at, Kind kind = PLAIN, bool on = false) const {
    static const UINT32 top[] = { 0xe3c691, 0xfff3d6, 0xe58b4e }, over[] = { 0xefd6a4, 0xfffaf0, 0xf09a5e }, below[] = { 0xc9a66b, 0xe5cf9f, 0xb9622f };
    buttons.push_back({ id, at });
    if (on) { step(at, 0xe58b4e); at = D2D1::RectF(at.left + 1.5f, at.top + 1.5f, at.right - 1.5f, at.bottom - 1.5f); }
    thick(at, under == id ? over[kind] : top[kind], below[kind]);
  }
};

static void icon(const Pen &pen, const char *lines, float x, float y, UINT32 rgb) { // 22 wide
  if (!pen.ink) return;
  ComPtr<ID2D1PathGeometry> shape;
  ComPtr<ID2D1GeometrySink> into;
  ComPtr<ID2D1StrokeStyle> round;
  ComPtr<ID2D1SolidColorBrush> brush;
  if (FAILED(paper->CreatePathGeometry(&shape)) || FAILED(shape->Open(&into))) return;
  bool begun = false;
  for (const char *at = lines; *at;) {
    char *next;
    D2D1_POINT_2F to;
    to.x = x + strtof(at, &next) * 22 / 24;
    to.y = y + strtof(next, &next) * 22 / 24;
    if (begun) into->AddLine(to); else into->BeginFigure(to, D2D1_FIGURE_BEGIN_HOLLOW);
    begun = true;
    if (*next == '|') { into->EndFigure(D2D1_FIGURE_END_OPEN); begun = false; next++; }
    at = next;
  }
  if (begun) into->EndFigure(D2D1_FIGURE_END_OPEN);
  into->Close();
  paper->CreateStrokeStyle(D2D1::StrokeStyleProperties(D2D1_CAP_STYLE_ROUND, D2D1_CAP_STYLE_ROUND, D2D1_CAP_STYLE_ROUND, D2D1_LINE_JOIN_ROUND), nullptr, 0, &round);
  pen.ink->CreateSolidColorBrush(colour(rgb), &brush);
  pen.ink->DrawGeometry(shape.Get(), brush.Get(), 1.65f, round.Get());
}

static bool telling() { return !news.empty() && GetTickCount64() < newsUntil; }
static wstring saidWhen() { // "said they were going to sleep", and when
  wstring said = mate.status == L"custom" ? fill(T(L"說「{}」"), mate.emoji + mate.words) : T(statusNamed(mate.status).said);
  if (!mateLeft || matePresent || said.empty()) return L"";
  FILETIME t;
  SYSTEMTIME utc, here;
  ULONGLONG ticks = (ULONGLONG)(leftAt - clockOff + 11644473600000LL) * 10000;
  t.dwLowDateTime = (DWORD)ticks; t.dwHighDateTime = (DWORD)(ticks >> 32);
  FileTimeToSystemTime(&t, &utc);
  SystemTimeToTzSpecificLocalTime(nullptr, &utc, &here);
  wchar_t at[8];
  swprintf_s(at, L"%02d:%02d", here.wHour, here.wMinute);
  return said + L" · " + at;
}
static wstring notice() { // the line above the strip, if there is one
  if (telling()) return news;
  if (linked == SIGNED_OUT) return T(L"還沒有登入");
  if (linked != ONLINE) return linked == ELSEWHERE ? T(L"在另一台電腦開著") : T(L"連線中…");
  if (opened == MATE) return mateName() + L" " + (matePresent ? doing(mate) : saidWhen());
  return L"";
}

static const float ROW = 50, HIGH = 32, IN_ = 8, GAP = 4; // the strip, a button, from its edge to the first button, between two
static void layOut(ID2D1RenderTarget *ink) {
  Pen pen = { ink };
  buttons.clear();
  const wstring above = notice();
  const bool strip = hovering, ready = linked != SIGNED_OUT;
  const Timer mine = timerOf(me);
  const float aboveWidth = above.empty() ? 0 : std::min(300.f, Pen::wide(above, 13) + 24);

  // what is on the strip
  wstring emoji, words;
  if (mine == RESTING) { emoji = L"☕"; words = clockText(me.end + me.rest - nowMs()); }
  else if (me.status == L"custom") { emoji = me.emoji; words = me.words; }
  else { emoji = statusNamed(me.status).emoji; words = T(statusNamed(me.status).name); }
  const wstring clock = mine != FOCUSING ? L"" : clockText(me.up ? nowMs() - me.up : me.end - nowMs());
  const float wordsWidth = std::min(110.f, Pen::wide(words, 13)), first = mine == FOCUSING ? std::max(52.f, Pen::wide(clock, 16) + 10) : 34 + (words.empty() ? 0 : wordsWidth + 6);
  const float stripWidth = !strip ? 0 : !ready ? 2 * IN_ + 168 + GAP + 34 : 2 * IN_ + first + (mine == FOCUSING ? 0 : GAP + 38) + 2 * (GAP + 34);

  // what is open over it
  const bool timeSheet = strip && ready && opened == TIMES && mine != FOCUSING;
  const float sheetWidth_ = timeSheet ? 2 * IN_ + 3 * 56 + 2 * GAP : 0;
  const float sheetHeight_ = timeSheet ? 2 * IN_ + 2 + 42 + GAP + 30 : 0;

  const float W = std::max({ aboveWidth, stripWidth, sheetWidth_ });
  float y = 0;
  if (aboveWidth) {
    D2D1_RECT_F at = D2D1::RectF((W - aboveWidth) / 2, 0, (W + aboveWidth) / 2, 32);
    pen.sheet(at);
    pen.text(above, D2D1::RectF(at.left + 10, 1, at.right - 10, 29), 13, INK, true, true);
    y = 32 + GAP;
  }
  if (sheetWidth_) {
    const float left = (W - sheetWidth_) / 2 + IN_, right_ = (W + sheetWidth_) / 2 - IN_;
    pen.sheet(D2D1::RectF(left - IN_, y, right_ + IN_, y + sheetHeight_));
    const float next = y + sheetHeight_ + GAP;
    y += IN_;
    const wchar_t *big[] = { L"25", L"50", L"∞" }, *small_[] = { L"5", L"10", T(L"往上數") };
    const int minutes[] = { 25, 50, 0 };
    for (int i = 0; i < 3; i++) {
      float x = left + i * (56 + GAP);
      pen.tile(SHORT_FOCUS + i, D2D1::RectF(x, y, x + 56, y + 42), Pen::LIGHT, focusFor == minutes[i]);
      pen.text(big[i], D2D1::RectF(x, y + 2, x + 56, y + 24), 17, INK, true, true);
      pen.text(small_[i], D2D1::RectF(x, y + 23, x + 56, y + 39), 11.5f, INK, true, false, .75f);
    }
    const float top = y + 42 + GAP, middle = top + 14;
    pen.tile(LESS_TIME, D2D1::RectF(left, top, left + 34, top + 30));
    pen.tile(MORE_TIME, D2D1::RectF(right_ - 34, top, right_, top + 30));
    pen.box(D2D1::RectF(left + 12, middle - 1, left + 22, middle + 1), 0, INK);
    pen.box(D2D1::RectF(right_ - 22, middle - 1, right_ - 12, middle + 1), 0, INK);
    pen.box(D2D1::RectF(right_ - 18, middle - 5, right_ - 16, middle + 5), 0, INK);
    pen.text(focusFor ? fill(T(L"{} 分鐘"), std::to_wstring(focusFor)) : L"∞", D2D1::RectF(left + 36, top, right_ - 36, top + 28), 14, INK, true, true);
    y = next;
  }
  if (strip) {
    float x = (W - stripWidth) / 2;
    pen.sheet(D2D1::RectF(x, y, x + stripWidth, y + ROW));
    x += IN_; y += IN_;
    const float middle = y + 15;
    auto take = [&](float width) { D2D1_RECT_F at = D2D1::RectF(x, y, x + width, y + HIGH); x += width + GAP; return at; };
    if (!ready) {
      D2D1_RECT_F at = take(168);
      pen.tile(SIGN_IN, at, Pen::MAIN);
      pen.text(T(L"用 8 位登入碼登入"), D2D1::RectF(at.left, at.top, at.right, at.bottom - 2), 14, 0xffffff, true, true);
    } else {
      D2D1_RECT_F at = take(first);
      if (mine == FOCUSING) { pen.tile(PICK_STATUS, at, Pen::LIGHT); pen.text(clock, D2D1::RectF(at.left, at.top, at.right, at.bottom - 2), 16, INK, true, true); }
      else {
        pen.tile(PICK_STATUS, at, Pen::LIGHT);
        pen.emoji(emoji, at.left + 17, middle);
        pen.text(words, D2D1::RectF(at.left + 32, at.top, at.left + 32 + wordsWidth, at.bottom - 2), 13, INK, false, true);
        at = take(38);
        pen.tile(PICK_TIME, at, Pen::LIGHT, opened == TIMES);
        pen.text(focusFor ? std::to_wstring(focusFor) : L"∞", D2D1::RectF(at.left, at.top, at.right, at.bottom - 2), 14, INK, true, true);
      }
      at = take(34);
      const float c = at.left + 17;
      pen.tile(TIMER, at, mine == FOCUSING ? Pen::PLAIN : Pen::MAIN);
      if (mine == FOCUSING) pen.box(D2D1::RectF(c - 5, middle - 5, c + 5, middle + 5), 0, INK);
      else if (canUndo()) icon(pen, ICON_UNDO, c - 11, middle - 11, 0xffffff);
      else pen.shape({ { c - 4, middle - 6 }, { c + 7, middle }, { c - 4, middle + 6 } }, 0xffffff);
    }
    D2D1_RECT_F at = take(34);
    pen.tile(HOME_PAGE, at);
    if (ink) { // a box with an arrow out of it
      const float c = at.left + 17;
      ComPtr<ID2D1SolidColorBrush> brush;
      ink->CreateSolidColorBrush(colour(INK), &brush);
      auto line = [&](float a, float b, float d, float e) { ink->DrawLine({ c + a, middle + b }, { c + d, middle + e }, brush.Get(), 1.8f); };
      line(1.5f, -6, 6.9f, -6); line(6, -6, 6, -.6f); line(6, -6, -.5f, .5f);
      line(-1.5f, -5, -6.9f, -5); line(-6, -5, -6, 6.9f); line(-6, 6, 5.9f, 6); line(5, 6, 5, 2);
    }
    y += ROW - IN_ + GAP;
  }
  cardWidth = W; cardHeight = std::max(1.f, y - GAP + 2); // 2: the shadow
}

// Over the friend's head: what they are doing, or the wave and the heart. Greyer, with dots for a tail,
// when they left and said what for.
static bool bothHere() { return linked == ONLINE && matePresent && mate.online; }
static wstring iconOf(const Person &who) { // what someone does, as in public/bubbles.js
  const Timer timer = timerOf(who);
  return timer == FOCUSING ? (who.away ? L"📱" : who.act.empty() ? L"📖" : actEmoji(who)) : timer == RESTING ? L"☕" : who.status == L"custom" ? who.emoji : statusNamed(who.status).emoji;
}
static void bubbleShape(const Pen &pen, float W, float H, bool thought) { // with its tail
  pen.sheet(D2D1::RectF(0, 0, W, H), thought);
  if (thought) { pen.box(D2D1::RectF(W / 2 - 3, H + 2, W / 2 + 2, H + 5), 0, EDGE); pen.box(D2D1::RectF(W / 2 + 1, H + 6, W / 2 + 4, H + 8), 0, EDGE); }
  else for (int i = 0; i < 3; i++) pen.box(D2D1::RectF(W / 2 - 6 + 2 * i, H + 2 * i - .5f, W / 2 + 6 - 2 * i, H + 2 * i + 2), 0, EDGE);
}
static void layOutBubble(ID2D1RenderTarget *ink) {
  Pen pen = { ink };
  std::vector<Button> others;
  others.swap(buttons);
  const bool open_ = opened == MATE && bothHere(), thought = !matePresent;
  const wstring emoji = iconOf(mate);
  const bool talks = !open_ && emoji == L"💬" && !mate.words.empty(); // that picture says nothing, so the words do
  const float words = talks ? std::min(100.f, Pen::wide(mate.words, 12)) : 0;
  const float W = open_ ? 2 * IN_ + 2 * 34 + GAP : talks ? words + 16 : 32, H = open_ ? ROW : 28;
  bubbleShape(pen, W, H, thought);
  if (open_) {
    const bool sent = GetTickCount64() - wavedAt < 3000;
    const wchar_t *what[] = { L"👋", L"❤️" };
    for (int i = 0; i < 2; i++) {
      float x = IN_ + i * (34 + GAP);
      if (sent) pen.thick(D2D1::RectF(x, IN_, x + 34, IN_ + HIGH), PAPER, SHADE); else pen.tile(WAVE + i, D2D1::RectF(x, IN_, x + 34, IN_ + HIGH));
      pen.emoji(what[i], x + 17, IN_ + 15);
    }
  } else {
    buttons.push_back({ TAP_MATE, D2D1::RectF(0, 0, W, H) });
    if (talks) pen.text(mate.words, D2D1::RectF(8, 0, W - 8, H - 2), 12, INK, true, true);
    else pen.emoji(emoji, W / 2, H / 2 - 1, 18);
  }
  bubbleWidth = W; bubbleHeight = H + 8;
  bubbleButtons.swap(buttons);
  buttons.swap(others);
}
static bool bubbleWanted() { return hovering && linked == ONLINE && (bothHere() || !saidWhen().empty()); }

static float cardScale() { return GetDpiForWindow(window) / 96.0f; }
static LONG iconsTop = LONG_MAX; // where the icons over the heads begin, see icons.h
static RECT roomDrawn(); // in main.cpp: where the room is, without the empty edges
static bool headOf(int who, POINT &at); // in main.cpp: just above someone's head, on the screen
static bool openPaper() {
  if (!paper) {
    D2D1CreateFactory(D2D1_FACTORY_TYPE_SINGLE_THREADED, paper.GetAddressOf());
    DWriteCreateFactory(DWRITE_FACTORY_TYPE_SHARED, __uuidof(IDWriteFactory), (IUnknown **)letters.GetAddressOf());
  }
  return paper && letters;
}
// Puts a drawing on a see-through window; its size is given as on a screen at 100%.
static void present(HWND hwnd, POINT at, float width, float height, void (*draw)(ID2D1RenderTarget *), float k = cardScale(), BYTE solid = 255) {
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
      BLENDFUNCTION blend = { AC_SRC_OVER, 0, solid, AC_SRC_ALPHA };
      UpdateLayeredWindow(hwnd, screen, &at, &size_, memory, &zero, 0, &blend, ULW_ALPHA);
    }
    SelectObject(memory, before);
    DeleteObject(bitmap);
  }
  DeleteDC(memory);
  ReleaseDC(nullptr, screen);
}
static void drawBubble() {
  POINT head;
  bool on = cardShown && bubbleWanted() && headOf(1 - seat, head);
  if (on) {
    layOutBubble(nullptr);
    float k = cardScale();
    present(bubble, { head.x - (LONG)std::lround(bubbleWidth * k / 2), head.y - (LONG)std::ceil(bubbleHeight * k) }, bubbleWidth, bubbleHeight, layOutBubble);
  }
  if (on == bubbleShown) return;
  bubbleShown = on;
  if (on) SetWindowPos(bubble, HWND_TOPMOST, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_SHOWWINDOW);
  else ShowWindow(bubble, SW_HIDE);
}
static void drawCard() {
  if (!cardShown || !openPaper()) return;
  if (!bothHere() && saidWhen().empty() && opened == MATE) opened = CLOSED;
  layOut(nullptr);
  float k = cardScale();
  int w = (int)std::ceil(cardWidth * k), h = (int)std::ceil(cardHeight * k);
  RECT room = roomDrawn();
  room.top = std::min(room.top, iconsTop); // the strip stands over them
  MONITORINFO info = { sizeof info };
  GetMonitorInfoW(MonitorFromRect(&room, MONITOR_DEFAULTTONEAREST), &info);
  POINT at = { std::clamp<LONG>((room.left + room.right - w) / 2, info.rcWork.left + 4, std::max<LONG>(info.rcWork.left + 4, info.rcWork.right - w - 4)), room.top - h - 2 };
  if (at.y < info.rcWork.top + 4) at.y = info.rcWork.top + 4; // no space above: over the room
  present(card, at, cardWidth, cardHeight, layOut);
  drawBubble();
}
static void raiseCard() { // the room moved, changed or came to the front: both follow it
  if (!cardShown) return;
  drawCard();
  for (HWND one : { card, bubble }) SetWindowPos(one, HWND_TOPMOST, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
}
static void dropPaper() { largeFont.Reset(); largeInk.Reset(); large.Reset(); paper.Reset(); letters.Reset(); } // memory that is only needed while drawing
static void showCard(bool on) {
  if (on && !cardShown) {
    cardShown = true;
    drawCard();
    SetWindowPos(card, HWND_TOPMOST, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_SHOWWINDOW);
  } else if (!on && cardShown) {
    cardShown = false; under = 0; opened = CLOSED;
    ShowWindow(card, SW_HIDE);
    drawBubble();
    dropPaper();
  }
}
static void announce(const wstring &what) { news = what; newsUntil = GetTickCount64() + 6000; if (cardShown) drawCard(); }

static int buttonAt(LPARAM l, const std::vector<Button> &buttons = ::buttons) {
  float k = cardScale(), x = GET_X_LPARAM(l) / k, y = GET_Y_LPARAM(l) / k;
  for (auto &one : buttons) if (x >= one.at.left && x < one.at.right && y >= one.at.top && y < one.at.bottom) return one.id;
  return 0;
}
static LRESULT CALLBACK handleCard(HWND hwnd, UINT message, WPARAM w, LPARAM l) {
  switch (message) {
    case WM_MOUSEACTIVATE: return MA_NOACTIVATE;
    case WM_SETCURSOR: SetCursor(LoadCursorW(nullptr, under ? IDC_HAND : IDC_ARROW)); return TRUE;
    case WM_MOUSEMOVE: {
      int now = buttonAt(l, hwnd == bubble ? bubbleButtons : buttons);
      if (now != under) { under = now; drawCard(); }
      TRACKMOUSEEVENT leave = { sizeof leave, TME_LEAVE, hwnd, 0 };
      TrackMouseEvent(&leave);
      return 0;
    }
    case WM_MOUSELEAVE: if (under) { under = 0; drawCard(); } return 0;
    case WM_LBUTTONUP: if (int id = buttonAt(l, hwnd == bubble ? bubbleButtons : buttons)) press(id); return 0;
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
        if (digits.size() != 8) { SetWindowTextW(answerLine, T(L"登入碼是 8 個數字。")); return 0; }
        SetWindowTextW(answerLine, T(L"正在連接…"));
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
  asking = CreateWindowExW(WS_EX_TOPMOST, L"NearoSignIn", T(L"登入 Nearo"), style, (work.left + work.right - w) / 2, (work.top + work.bottom - h) / 2, w, h, nullptr, nullptr, self, nullptr);
  askingFont = CreateFontW(-px(14), 0, 0, 0, FW_NORMAL, 0, 0, 0, DEFAULT_CHARSET, 0, 0, CLEARTYPE_QUALITY, 0, L"Microsoft JhengHei UI");
  auto add = [&](const wchar_t *kind, const wchar_t *text, DWORD more, int id, int x, int y, int wide_, int high) {
    HWND made = CreateWindowExW(wcscmp(kind, L"EDIT") ? 0 : WS_EX_CLIENTEDGE, kind, text, WS_CHILD | WS_VISIBLE | more, px(x), px(y), px(wide_), px(high), asking, (HMENU)(INT_PTR)id, self, nullptr);
    SendMessageW(made, WM_SETFONT, (WPARAM)askingFont, TRUE);
    return made;
  };
  add(L"STATIC", T(L"在 Nearo 按：設定 › 登入方式 › 連接其他裝置\n把那裡的 8 位登入碼打在這裡。"), 0, 0, 20, 16, 340, 44);
  digitsBox = add(L"EDIT", L"", WS_TABSTOP | ES_CENTER | ES_AUTOHSCROLL, 3, 20, 70, 340, 30);
  SendMessageW(digitsBox, EM_SETLIMITTEXT, 12, 0);
  answerLine = add(L"STATIC", L"", SS_CENTER, 4, 20, 108, 340, 24);
  add(L"BUTTON", T(L"打開 Nearo"), WS_TABSTOP, 5, 20, 144, 164, 34);
  goButton = add(L"BUTTON", T(L"連接"), WS_TABSTOP | BS_DEFPUSHBUTTON, IDOK, 196, 144, 164, 34);
  ShowWindow(asking, SW_SHOW);
  SetForegroundWindow(asking);
  SetFocus(digitsBox);
}
static void answered(int status) { // what the server said about the digits
  if (!asking) return;
  if (status == 200) { DestroyWindow(asking); return; }
  EnableWindow(goButton, TRUE);
  SetWindowTextW(answerLine, status == 404 || status == 400 ? T(L"登入碼不正確或已過期。") : status == 409 ? T(L"這是配對碼，不是登入碼。") : status == 429 ? T(L"試太多次了，請 10 分鐘後再試。") : T(L"暫時連不上 Nearo，請再試一次。"));
  SetFocus(digitsBox);
  SendMessageW(digitsBox, EM_SETSEL, 0, -1);
}
