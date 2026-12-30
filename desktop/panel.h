// The panel, with the phone's one as its model (docs/ui.md): what you can do under tabs, a focus and the music; behind
// it, or on a right click and from the icon next to the clock, how the room looks, and the rare things behind the
// three dots. Drawn like the card (card.h), whose buttons it shares, because the card is never open at the same time.
#pragma once

static HWND panel;
static enum { DOING, SETTINGS, RARE } page = SETTINGS, firstPage = SETTINGS; // firstPage: the one it opened with
static int tab = TAB_RECENT, shelfRow = 0; // which tiles are there; the row at the top
static bool lengths = false;      // how long a focus is, in place of the tiles
static std::vector<Act> shelf;    // the tiles of the tab. They stay as they are while they show, so that nothing moves under the mouse
static bool shelfFocus = false;   // they are for a focus
static int marked = 0;            // the button chosen with the keyboard
static bool throughNow = false;   // clicks started to pass while it was open
static ULONGLONG panelClosed = 0;
static POINT panelAt;             // its left and lower edge: it stays where it opened, so a slider never runs away from the mouse
static LONG panelTop;             // as high as it may reach
static ComPtr<IWICBitmap> lookPictures[3];
static bool showsApp() { return playing != NO_MUSIC; } // a music app is there
static float panelHeight() {
  return page == DOING ? 314.f : page == RARE ? 498.f + (restSmall ? 46 : 0) : 508.f + (songNow.empty() ? 0 : 16) + (showsApp() ? 56 : 0);
}

enum { SIZE_BAR = 90, OPACITY_BAR, MORE, BACK, SONG_BACK, SONG_PLAY, SONG_NEXT, LESS_MUSIC, MORE_MUSIC, MUSIC_BAR, AROUND_BAR, MUSIC_ON, AROUND_ON,
  TO_SETTINGS, PICK_LENGTH, NEW_OWN, USE_OWN, TAB_1 = 150, TILE_1 = 200, MOTION_1 = 300 }; // TAB_1 + n: a tab; TILE_1 + n: the nth tile of the shelf; MOTION_1 + n: the nth to go with your own words
#include "write.h"
static bool isBar(int id) { return id == SIZE_BAR || id == OPACITY_BAR || id == MUSIC_BAR || id == AROUND_BAR; }
static const float PANEL_W = 352, EDGE_ = 12, BAR_FROM = 64, BAR_TO = 270, SHELF_TOP = 117, SHELF_HIGH = 128, SHELF_STEP = 110, MOTIONS_END = 306;
static const UINT32 PANEL_ = 0x302821, LINE_ = 0x6d5544, BUTTON_ = 0x40352b, TRACK_ = 0x57483a, GOLD = 0xebc28b, TEXT_ = 0xf5e8d5, QUIET_ = 0xc9b8a7, DARK = 0x251b15, FOCUS_ = 0xffda99, KNOB = 0xfff3dc; // as in public/style.css

static void icon(const Pen &pen, const char *lines, D2D1_RECT_F in, UINT32 rgb) { icon(pen, lines, (in.left + in.right) / 2 - 11, (in.top + in.bottom) / 2 - 11, rgb); } // in the middle
static void ring(const Pen &pen, D2D1_RECT_F at, float round, UINT32 rgb, float thick, float outside = 0, float solid = 1) { // outside: how far its middle is from the edge
  if (!pen.ink) return;
  ComPtr<ID2D1SolidColorBrush> brush;
  pen.ink->CreateSolidColorBrush(colour(rgb, solid), &brush);
  pen.ink->DrawRoundedRectangle(D2D1::RoundedRect(D2D1::RectF(at.left - outside, at.top - outside, at.right + outside, at.bottom + outside), round + outside, round + outside), brush.Get(), thick);
}
static void readLookPictures() {
  ComPtr<IWICImagingFactory> factory;
  if (lookPictures[0] || FAILED(CoCreateInstance(CLSID_WICImagingFactory, nullptr, CLSCTX_INPROC_SERVER, IID_PPV_ARGS(&factory)))) return;
  for (int i = 0; i < 3; i++) {
    HRSRC found = FindResourceW(nullptr, MAKEINTRESOURCEW(10 + i), RT_RCDATA);
    ComPtr<IStream> stream;
    ComPtr<IWICBitmapDecoder> decoder;
    ComPtr<IWICBitmapFrameDecode> frame;
    ComPtr<IWICBitmapSource> pixels;
    if (!found) continue;
    stream.Attach(SHCreateMemStream((const BYTE *)LockResource(LoadResource(nullptr, found)), SizeofResource(nullptr, found)));
    if (SUCCEEDED(factory->CreateDecoderFromStream(stream.Get(), nullptr, WICDecodeMetadataCacheOnLoad, &decoder)) && SUCCEEDED(decoder->GetFrame(0, &frame))
      && SUCCEEDED(WICConvertBitmapSource(GUID_WICPixelFormat32bppPBGRA, frame.Get(), &pixels))) factory->CreateBitmapFromSource(pixels.Get(), WICBitmapCacheOnLoad, &lookPictures[i]);
  }
}

// A picture of the strip as large as it takes to fill the tile: whole pixels first, so that they stay sharp.
static bool tilePicture(const Pen &pen, const wstring &does, bool own, D2D1_RECT_F at) { // for one of their own that has no picture, its emoji says more
  auto found = std::find(tileNames.begin(), tileNames.end(), does);
  if (does.empty() || (own && does == L"here") || found == tileNames.end()) return false;
  if (!pen.ink) return true;
  float dots, same;
  pen.ink->GetDpi(&dots, &same);
  const float side = std::max(at.right - at.left, at.bottom - at.top);
  const int n = std::max(1, (int)std::ceil(side * dots / 96 / TILE - .02f)), from = (int)(found - tileNames.begin()) * TILE, across = (int)tileNames.size() * TILE;
  std::vector<DWORD> large_((size_t)TILE * n * TILE * n);
  for (int y = 0; y < TILE * n; y++) for (int x = 0; x < TILE * n; x++) large_[(size_t)y * TILE * n + x] = tilePixels[(size_t)(y / n) * across + from + x / n];
  ComPtr<ID2D1Bitmap> picture;
  ComPtr<ID2D1BitmapBrush> brush;
  if (FAILED(pen.ink->CreateBitmap(D2D1::SizeU(TILE * n, TILE * n), large_.data(), TILE * n * 4, D2D1::BitmapProperties(D2D1::PixelFormat(DXGI_FORMAT_B8G8R8A8_UNORM, D2D1_ALPHA_MODE_PREMULTIPLIED)), &picture))) return false;
  const float k = side / (TILE * n);
  if (FAILED(pen.ink->CreateBitmapBrush(picture.Get(), D2D1::BitmapBrushProperties(D2D1_EXTEND_MODE_CLAMP, D2D1_EXTEND_MODE_CLAMP, D2D1_BITMAP_INTERPOLATION_MODE_LINEAR),
    D2D1::BrushProperties(1, D2D1::Matrix3x2F::Scale(k, k) * D2D1::Matrix3x2F::Translation((at.left + at.right - side) / 2, at.top)), &brush))) return false;
  pen.ink->FillRoundedRectangle(D2D1::RoundedRect(at, 16, 16), brush.Get());
  return true;
}
static void playMark(const Pen &pen, D2D1_RECT_F in, bool plays, UINT32 rgb) {
  const float m = (in.left + in.right) / 2, c = (in.top + in.bottom) / 2;
  if (plays) { pen.box(D2D1::RectF(m - 6, c - 6.5f, m - 2, c + 6.5f), 1, rgb); pen.box(D2D1::RectF(m + 2, c - 6.5f, m + 6, c + 6.5f), 1, rgb); }
  else pen.shape({ { m - 5, c - 8 }, { m + 8, c }, { m - 5, c + 8 } }, rgb);
}
static void skipMark(const Pen &pen, D2D1_RECT_F in, bool next, UINT32 rgb) {
  const float m = (in.left + in.right) / 2, c = (in.top + in.bottom) / 2, d = next ? 1.f : -1.f;
  pen.shape({ { m - 5 * d, c - 6 }, { m + 3 * d, c }, { m - 5 * d, c + 6 } }, rgb);
  pen.box(D2D1::RectF(m + 4 * d - 1, c - 6, m + 4 * d + 1, c + 6), 0, rgb);
}
static D2D1_RECT_F square(float x, float y, float side = 44) { return D2D1::RectF(x, y, x + side, y + side); }
// The music that the buttons on the first page are for: the app in use, or Nearo's own.
static bool appMusic() { return playing == PLAYING || (playing == PAUSED && !soundOn[MUSIC]); }

static float motionsHidden() { return std::max(0.f, (((int)motions().size() + 3) / 4) * SHELF_STEP + 6 - (MOTIONS_END - SHELF_TOP)); } // how much of them doesn't fit

static void layOutPanel(ID2D1RenderTarget *ink) {
  Pen pen = { ink };
  const float W = PANEL_W, H = panelHeight(), P = EDGE_;
  buttons.clear();
  pen.box(D2D1::RectF(0, 0, W, H), 22, LINE_);
  pen.box(D2D1::RectF(1, 1, W - 1, H - 1), 21, PANEL_);
  auto place_ = [&](int id, D2D1_RECT_F at) { buttons.push_back({ id, at }); };
  // A round button. Gold is for the main one here, and for what is switched on.
  auto round = [&](int id, D2D1_RECT_F at, bool gold = false, bool bare = false) {
    const float r = (at.right - at.left) / 2;
    place_(id, at);
    if (!bare || gold) pen.box(at, r, gold ? GOLD : BUTTON_);
    if (under == id) pen.box(at, r, gold ? 0xffffff : TEXT_, gold ? .25f : .14f);
    return gold ? DARK : TEXT_;
  };
  auto end = [&] {
    for (auto &one : buttons) if (one.id == marked) {
      const float wide_ = one.at.right - one.at.left, high = one.at.bottom - one.at.top;
      ring(pen, one.at, wide_ == high ? wide_ / 2 : 12, FOCUS_, 2, -1);
    }
  };
  auto head = [&](const wchar_t *name) {
    float x = P + 4;
    if (page == RARE || linked != SIGNED_OUT) { D2D1_RECT_F at = square(P, P); icon(pen, ICON_BACK, at, round(BACK, at, false, true)); x = P + 48; }
    pen.text(name, D2D1::RectF(x, P, W - P - 92, P + 44), 18, TEXT_, false, true);
  };

  if (page == RARE) {
    head(T(L"更多"));
    float y = P + 52;
    auto rows_ = [&](int count) { pen.box(D2D1::RectF(P, y, W - P, y + 46 * count), 16, 0x3a3027); };
    auto row = [&](int id, const char *lines, const wchar_t *name, int on = -1, bool first = false) { // on: 0 or 1 is a switch
      D2D1_RECT_F at = D2D1::RectF(P, y, W - P, y + 46);
      place_(id, at);
      if (!first) pen.box(D2D1::RectF(P, y, W - P, y + 1), 0, 0x4b3e32);
      if (under == id) pen.box(at, 12, TEXT_, .1f);
      icon(pen, lines, P + 14, y + 12, GOLD);
      pen.text(name, D2D1::RectF(P + 50, y, W - P - (on < 0 ? 14 : 64), y + 46), 15, TEXT_);
      if (on >= 0) {
        const float x = W - P - 58, middle = y + 23, knob = on ? x + 31 : x + 13;
        pen.box(D2D1::RectF(x, middle - 13, x + 44, middle + 13), 13, on ? GOLD : 0x5b4b3d);
        pen.box(D2D1::RectF(knob - 10, middle - 10, knob + 10, middle + 10), 10, KNOB);
      }
      y += 46;
    };
    rows_(restSmall ? 6 : 5);
    row(FRONT, ICON_FRONT, T(L"一直在最上面"), front, true);
    row(HIDE_FULL, ICON_FULL, T(L"全螢幕時藏起來"), hideFull);
    row(STARTUP, ICON_START, T(L"開機時打開"), startsWithWindows());
    row(REST_BREAKS, ICON_CUP, T(L"休息時音樂停"), restBreaks);
    row(REST_SMALL, ICON_PAUSES, T(L"專注中小停頓"), restSmall);
    if (restSmall) { // so many minutes of music, then a short pause
      D2D1_RECT_F less = square(P + 50, y + 1), more = square(W - P - 58, y + 1);
      pen.text(L"－", less, 16, round(LESS_MUSIC, less), true);
      pen.text(L"＋", more, 16, round(MORE_MUSIC, more), true);
      pen.text(fill(T(L"每 {} 分鐘"), std::to_wstring(restEvery)), D2D1::RectF(less.right, y, more.left, y + 46), 15, TEXT_, true);
      y += 46;
    }
    y += 8;
    rows_(4);
    row(CORNER, ICON_CORNER, T(L"回到右下角"), -1, true);
    row(USE, ICON_USE, T(L"用量"));
    row(SIGN, ICON_SIGN, linked == SIGNED_OUT ? T(L"登入") : T(L"登出"));
    row(QUIT, ICON_QUIT, T(L"關閉"));
    return end();
  }

  if (page == SETTINGS) {
    head(T(L"設定"));
    D2D1_RECT_F home = square(W - P - 88, P), more = square(W - P - 44, P);
    icon(pen, ICON_HOME, home, round(OPEN_SITE, home, false, true));
    const UINT32 dots = round(MORE, more, false, true);
    for (int i = -1; i <= 1; i++) pen.box(D2D1::RectF(W - P - 24 + i * 7, P + 20, W - P - 20 + i * 7, P + 24), 2, dots);
    const wchar_t *names[] = { T(L"沒有牆"), T(L"整間"), T(L"兩個人") };
    for (int i = 0; i < 3; i++) {
      const float third = (W - 2 * P - 30) / 3, x = P + 5 + i * (third + 10);
      const bool on = look == looks[i];
      D2D1_RECT_F at = D2D1::RectF(x, 64, x + third, 142);
      place_(LOOK + i, D2D1::RectF(x, 64, x + third, 168));
      pen.box(at, 16, BUTTON_);
      if (under == LOOK + i) pen.box(at, 16, TEXT_, .14f);
      if (on) ring(pen, at, 16, GOLD, 3, 3.5f);
      ComPtr<ID2D1Bitmap> picture;
      if (ink && lookPictures[i] && SUCCEEDED(ink->CreateBitmapFromWicBitmap(lookPictures[i].Get(), nullptr, &picture))) {
        D2D1_SIZE_U all = picture->GetPixelSize();
        float k = std::min((third - 8) / all.width, 70.f / all.height), w = all.width * k, h = all.height * k, left = x + (third - w) / 2, top = 64 + (78 - h) / 2;
        ink->DrawBitmap(picture.Get(), D2D1::RectF(left, top, left + w, top + h), 1, D2D1_BITMAP_INTERPOLATION_MODE_LINEAR);
      }
      pen.text(names[i], D2D1::RectF(x, 148, x + third, 168), 13, on ? 0xffffff : 0xe4d6c5, true, on);
    }
    auto slider = [&](int id, const char *lines, int value, int from, int to, float y, int button = 0, bool plays = false) {
      place_(id, D2D1::RectF(P, y, BAR_TO + 12, y + 46));
      icon(pen, lines, P + 6, y + 12, TEXT_);
      const float at = BAR_FROM + (BAR_TO - BAR_FROM) * std::clamp((value - from) / float(to - from), 0.f, 1.f), middle = y + 23, knob = under == id || sliding == id ? 12.f : 11.f;
      pen.box(D2D1::RectF(BAR_FROM, middle - 3, BAR_TO, middle + 3), 3, TRACK_);
      pen.box(D2D1::RectF(BAR_FROM, middle - 3, at, middle + 3), 3, GOLD);
      pen.box(D2D1::RectF(at - knob, middle - knob, at + knob, middle + knob), knob, KNOB);
      if (!button) return pen.text(std::to_wstring(value) + L"%", D2D1::RectF(W - P - 50, y, W - P, y + 46), 14, QUIET_, true);
      D2D1_RECT_F play_ = square(W - P - 46, y + 1);
      playMark(pen, play_, plays, round(button, play_, plays));
    };
    slider(SIZE_BAR, ICON_SIZE, size, 50, 300, 172);
    slider(OPACITY_BAR, ICON_OPACITY, opacity, 20, 100, 218);
    icon(pen, ICON_TILT, P + 6, 276, TEXT_);
    D2D1_RECT_F all = D2D1::RectF(BAR_FROM - 10, 265, W - P - 2, 309);
    ring(pen, all, 22, LINE_, 1, -.5f);
    const wchar_t *heights[] = { T(L"低"), T(L"中"), T(L"高") };
    for (int i = 0; i < 3; i++) {
      const float third = (all.right - all.left) / 3, x = all.left + i * third;
      D2D1_RECT_F at = D2D1::RectF(x, all.top, x + third, all.bottom);
      const bool on = tilt == (i == 0 ? 20 : i == 1 ? 35 : 50);
      place_(TILT_LOW + i, at);
      if (on) pen.box(at, 22, GOLD); else if (under == TILT_LOW + i) pen.box(at, 22, TEXT_, .1f);
      pen.text(heights[i], at, 15, on ? DARK : QUIET_, true, on);
    }
    auto toggle = [&](int i, int id, const char *lines, const wchar_t *name, bool on) {
      const float fourth = (W - 2 * P) / 4, x = P + i * fourth;
      D2D1_RECT_F at = square(x + fourth / 2 - 26, 322, 52);
      icon(pen, lines, at, round(id, at, on));
      pen.text(name, D2D1::RectF(x, 379, x + fourth, 397), 13, on ? TEXT_ : QUIET_, true);
    };
    toggle(0, SAVER, ICON_SAVER, T(L"省電"), saver);
    toggle(1, LOCK, ICON_LOCK, T(L"固定"), locked);
    toggle(2, THROUGH, ICON_THROUGH, T(L"穿過"), through);
    toggle(3, SKY, ICON_SKY, T(L"天氣"), sky);
    // Nearo's own music and surroundings
    const float named = songNow.empty() ? 0.f : 16.f;
    slider(MUSIC_BAR, ICON_NOTE, soundVolume[MUSIC], 0, 100, 404, MUSIC_ON, soundOn[MUSIC] && !soundRests[MUSIC]);
    if (named) pen.text(songNow, D2D1::RectF(BAR_FROM - 10, 446, BAR_TO + 10, 464), 13, QUIET_);
    slider(AROUND_BAR, ICON_RAIN, soundVolume[AROUND], 0, 100, 450 + named, AROUND_ON, soundOn[AROUND] && !soundRests[AROUND]);
    if (showsApp()) { // the song, and the buttons of a keyboard
      const float y = 500 + named, to = W - P - 134;
      icon(pen, ICON_APP, P + 6, y + 12, TEXT_);
      pen.text(songTitle.empty() ? T(L"音樂") : songTitle, songArtist.empty() ? D2D1::RectF(BAR_FROM - 10, y, to, y + 46) : D2D1::RectF(BAR_FROM - 10, y + 2, to, y + 24), 14, TEXT_);
      pen.text(songArtist, D2D1::RectF(BAR_FROM - 10, y + 23, to, y + 43), 13, QUIET_);
      for (int i = 0; i < 3; i++) {
        D2D1_RECT_F at = square(W - P - 134 + i * 44, y + 1);
        const bool plays = i == 1 && playing == PLAYING;
        const UINT32 rgb = round(SONG_BACK + i, at, plays, i != 1);
        if (i == 1) playMark(pen, at, plays, rgb); else skipMark(pen, at, i == 2, rgb);
      }
    }
    return end();
  }

  // ---- what you do. The friend first, with a wave or a heart for them
  const bool focus = timerOf(me) == FOCUSING, greets = bothHere() && GetTickCount64() - wavedAt >= 3000;
  const wstring said = linked == ELSEWHERE ? T(L"在另一台電腦開著") : linked != ONLINE ? T(L"連線中…") : matePresent ? doing(mate, false) : saidWhen().empty() ? T(L"不在") : saidWhen();
  const float nameWidth = std::min(130.f, Pen::wide(mateName(), 18)), greetings = W - P - 96;
  if (writing) head(T(L"我的"));
  else pen.text(mateName(), D2D1::RectF(P + 4, P, P + 4 + nameWidth, P + 44), 18, TEXT_, false, true);
  if (!writing) pen.text(said, D2D1::RectF(P + 14 + nameWidth, P, greetings - 8, P + 44), 15, QUIET_);
  const wchar_t *what[] = { L"👋", L"❤️" };
  for (int i = 0; i < 2 && !writing; i++) {
    D2D1_RECT_F at = square(greetings + i * 52, P);
    if (greets) round(WAVE + i, at); else pen.box(at, 22, BUTTON_, .5f);
    pen.text(what[i], at, 19, TEXT_, true, false, greets ? 1 : .4f);
  }

  if (writing) { // your own words, and what you are seen doing with them
    D2D1_RECT_F face = square(P, FIELD_T, FIELD_B - FIELD_T), box_ = D2D1::RectF(FIELD_L, FIELD_T, FIELD_R, FIELD_B), use = square(W - P - 48, FIELD_T, 48);
    if (!tilePicture(pen, doesFor(chosenEmoji), true, face)) { pen.box(face, 14, 0x8d7a68); pen.emoji(chosenEmoji, P + 24, FIELD_T + 24, 28); }
    pen.box(box_, 14, BUTTON_);
    ring(pen, box_, 14, GOLD, 2, -1);
    place_(USE_OWN, use);
    pen.box(use, 14, GOLD);
    if (under == USE_OWN) pen.box(use, 14, 0xffffff, .25f);
    icon(pen, ICON_USE_OWN, use, DARK);
    if (ink) ink->PushAxisAlignedClip(D2D1::RectF(4, SHELF_TOP, W - 4, MOTIONS_END), D2D1_ANTIALIAS_MODE_ALIASED);
    const auto all = motions();
    const float from = std::min(motionRow * SHELF_STEP, motionsHidden());
    for (int i = 0; i < (int)all.size(); i++) {
      const float wide_ = (W - 2 * P - 30) / 4, x = P + i % 4 * (wide_ + 10), y = SHELF_TOP + 6 + i / 4 * SHELF_STEP - from;
      if (y + 102 <= SHELF_TOP || y >= MOTIONS_END) continue;
      const int id = MOTION_1 + i;
      const bool on = all[i].kind == doesFor(chosenEmoji);
      D2D1_RECT_F at = D2D1::RectF(x, y, x + wide_, y + 78);
      place_(id, D2D1::RectF(x, std::max(y, SHELF_TOP), x + wide_, std::min(y + 102, MOTIONS_END)));
      if (!tilePicture(pen, all[i].kind, false, at)) { pen.box(at, 16, 0x8d7a68); pen.emoji(all[i].emoji, x + wide_ / 2, y + 39, 42); }
      if (on) ring(pen, at, 16, GOLD, 3, 3.5f); else if (under == id) ring(pen, at, 16, TEXT_, 2, 2, .6f);
      pen.text(T(all[i].name), D2D1::RectF(x - 3, y + 83, x + wide_ + 3, y + 102), 13, on ? 0xffffff : 0xe4d6c5, true, on);
    }
    if (ink) ink->PopAxisAlignedClip();
    return end();
  } else if (lengths && !focus) {
    const wchar_t *big[] = { L"25", L"50", L"∞" }, *small_[] = { L"5", L"10", T(L"往上數") };
    const int minutes[] = { 25, 50, 0 };
    for (int i = 0; i < 3; i++) {
      const float third = (W - 2 * P - 30) / 3, x = P + 5 + i * (third + 10);
      const bool on = focusFor == minutes[i];
      D2D1_RECT_F at = D2D1::RectF(x, 84, x + third, 162);
      place_(SHORT_FOCUS + i, at);
      pen.box(at, 16, BUTTON_);
      if (under == SHORT_FOCUS + i) pen.box(at, 16, TEXT_, .14f);
      if (on) ring(pen, at, 16, GOLD, 3, 3.5f);
      pen.text(big[i], D2D1::RectF(x, 94, x + third, 128), 24, TEXT_, true, true);
      pen.text(small_[i], D2D1::RectF(x, 128, x + third, 150), 14, QUIET_, true);
    }
    D2D1_RECT_F less = square(P + 5, 182), more = square(W - P - 49, 182);
    pen.text(L"－", less, 16, round(LESS_TIME, less), true);
    pen.text(L"＋", more, 16, round(MORE_TIME, more), true);
    pen.text(focusFor ? fill(T(L"{} 分鐘"), std::to_wstring(focusFor)) : L"∞", D2D1::RectF(less.right, 182, more.left, 226), 18, TEXT_, true, true);
  } else {
    const wchar_t *tabs[] = { T(L"常用"), T(L"做事"), T(L"生活"), T(L"活動"), T(L"我的") };
    for (int i = 0; i < TABS; i++) {
      const float fifth = (W - 2 * P) / (float)TABS, x = P + i * fifth;
      D2D1_RECT_F at = D2D1::RectF(x, 62, x + fifth, 109);
      place_(TAB_1 + i, at);
      if (under == TAB_1 + i && tab != i) pen.box(D2D1::RectF(x + 2, 64, x + fifth - 2, 104), 8, TEXT_, .08f);
      pen.text(tabs[i], D2D1::RectF(x, 62, x + fifth, 106), 15, tab == i ? TEXT_ : QUIET_, true, tab == i);
      pen.box(D2D1::RectF(x, 106, x + fifth, 109), 0, tab == i ? GOLD : TRACK_);
    }
    if (ink) ink->PushAxisAlignedClip(D2D1::RectF(4, SHELF_TOP, W - 4, SHELF_TOP + SHELF_HIGH), D2D1_ANTIALIAS_MODE_ALIASED);
    const Act now = actNow();
    const int first = tab == TAB_OWN ? 1 : 0; // the first one there is for a new one
    for (int n = shelfRow * 4; n < (int)shelf.size() + first; n++) {
      const float wide_ = (W - 2 * P - 30) / 4, x = P + n % 4 * (wide_ + 10), y = SHELF_TOP + 6 + (n / 4 - shelfRow) * SHELF_STEP;
      if (y >= SHELF_TOP + SHELF_HIGH) break;
      const int i = n - first;
      const bool fresh = i < 0, on = !fresh && sameAct(shelf[i], now);
      const int id = fresh ? NEW_OWN : TILE_1 + i;
      D2D1_RECT_F at = D2D1::RectF(x, y, x + wide_, y + 78);
      place_(id, D2D1::RectF(x, y, x + wide_, std::min(y + 102, SHELF_TOP + SHELF_HIGH)));
      if (fresh) { ring(pen, at, 16, GOLD, 2, -1); icon(pen, ICON_NEW, at, TEXT_); }
      else if (!tilePicture(pen, shelf[i].does, shelf[i].kind == L"custom", at)) { pen.box(at, 16, 0x8d7a68); pen.emoji(shelf[i].kind == L"custom" ? shelf[i].emoji : statusNamed(shelf[i].kind).emoji, x + wide_ / 2, y + 39, 42); }
      if (on) ring(pen, at, 16, GOLD, 3, 3.5f); else if (under == id) ring(pen, at, 16, TEXT_, 2, 2, .6f);
      const wstring name = fresh ? T(L"新的") : shelf[i].kind != L"custom" ? T(statusNamed(shelf[i].kind).name) : shelf[i].words;
      pen.text(name, D2D1::RectF(x - 3, y + 83, x + wide_ + 3, y + 102), 13, on ? 0xffffff : 0xe4d6c5, true, on);
    }
    if (ink) ink->PopAxisAlignedClip();
  }
  pen.box(D2D1::RectF(P, SHELF_TOP + SHELF_HIGH, W - P, SHELF_TOP + SHELF_HIGH + 1), 0, TRACK_);

  // ---- a focus, the music, and the ways on
  const float y = H - P - 44;
  D2D1_RECT_F timer = square(P, y), beside = D2D1::RectF(P + 50, y, P + (focus ? 118.f : 94.f), y + 44);
  if (linked == ONLINE) {
    const UINT32 rgb = round(TIMER, timer, true);
    if (focus) pen.box(D2D1::RectF(P + 16, y + 16, P + 28, y + 28), 2, rgb);
    else if (canUndo()) icon(pen, ICON_UNDO, timer, rgb);
    else playMark(pen, timer, false, rgb);
  } else { pen.box(timer, 22, BUTTON_); playMark(pen, timer, false, QUIET_); }
  if (focus) pen.text(clockText(me.up ? nowMs() - me.up : me.end - nowMs()), beside, 18, TEXT_, true, true);
  else {
    const UINT32 rgb = round(PICK_LENGTH, beside);
    if (lengths) ring(pen, beside, 22, GOLD, 2, -1);
    pen.text(focusFor ? std::to_wstring(focusFor) : L"∞", beside, 16, rgb, true, true);
  }
  const bool app = appMusic(), plays = app ? playing == PLAYING : soundOn[MUSIC] && !soundRests[MUSIC];
  const float from = beside.right + 8, to = from + (app ? 122.f : 78.f);
  ring(pen, D2D1::RectF(from, y, to, y + 44), 22, LINE_, 1, -.5f);
  for (int i = app ? 0 : 1; i <= (app ? 2 : 1); i++) {
    D2D1_RECT_F at = D2D1::RectF(from + 1 + (app ? i * 40.f : 0), y, from + (app ? 41 + i * 40.f : 77), y + 44);
    const int id = app ? SONG_BACK + i : MUSIC_ON;
    place_(id, at);
    if (under == id) pen.box(at, 20, TEXT_, .14f);
    if (!app) { icon(pen, ICON_NOTE, from + 14, y + 11, TEXT_); at.left += 32; } // it alone would look like another focus
    if (i == 1) playMark(pen, at, plays, TEXT_); else skipMark(pen, at, i == 2, TEXT_);
  }
  D2D1_RECT_F home = square(W - P - 88, y), set = square(W - P - 44, y);
  icon(pen, ICON_HOME, home, round(OPEN_SITE, home, false, true));
  icon(pen, ICON_SET, set, round(TO_SETTINGS, set, false, true));
  end();
}

static void fillShelf() {
  shelfFocus = timerOf(me) == FOCUSING;
  shelf = actsUnder(tab, shelfFocus);
  shelfRow = 0; // or where the chosen one is
  for (int i = 0; i < (int)shelf.size(); i++) if (sameAct(shelf[i], actNow())) shelfRow = (i + (tab == TAB_OWN ? 1 : 0)) / 4;
}
static void turnPage(int to) {
  stopWriting(true);
  page = to == DOING ? DOING : to == RARE ? RARE : SETTINGS;
  under = marked = 0;
  lengths = false;
  if (page == DOING) fillShelf();
}
static void closePanel();
static void leftWriter(HWND to) { if (writing && to != panel) closePanel(); }
static void drawPanel() {
  if (!menuOpen || !openPaper()) return;
  if (page == DOING && shelfFocus != (timerOf(me) == FOCUSING)) fillShelf(); // it began or ended meanwhile
  POINT at = { panelAt.x, std::max(panelTop, panelAt.y - (LONG)std::ceil(panelHeight() * cardScale())) };
  present(panel, at, PANEL_W, panelHeight(), layOutPanel);
}
static void raisePanel() { if (menuOpen) SetWindowPos(panel, HWND_TOPMOST, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE); }
static void closePanel() {
  if (!menuOpen) return;
  menuOpen = false; sliding = under = marked = 0;
  stopWriting(false);
  panelClosed = GetTickCount64();
  ShowWindow(panel, SW_HIDE);
  dropPaper();
  for (auto &one : lookPictures) one.Reset();
  tileNames.clear();
  std::vector<DWORD>().swap(tilePixels);
  if (throughNow && through) announce(T(L"按住 Ctrl 就點得到小屋"));
  throughNow = false;
}
// Beside the room, so that the room stays in sight. From the clock: above the icon, if the room isn't there.
static void openPanel(bool fromClock, bool toDo) { // toDo: with what you do, else with how the room looks
  if (fromClock && GetTickCount64() - panelClosed < 300) return; // this click has just closed it
  showCard(false);
  POINT mouse;
  GetCursorPos(&mouse);
  MONITORINFO info = { sizeof info };
  GetMonitorInfoW(MonitorFromPoint(mouse, MONITOR_DEFAULTTONEAREST), &info);
  RECT work = info.rcWork, room = roomDrawn(), both;
  tab = actNow().kind == L"custom" ? TAB_OWN : TAB_RECENT;
  turnPage(toDo ? DOING : SETTINGS);
  firstPage = page;
  float k = cardScale();
  int w = (int)std::ceil(PANEL_W * k), h = (int)std::ceil(panelHeight() * k), gap = (int)(8 * k);
  RECT at = { mouse.x - w / 2, work.bottom - h - gap, mouse.x + w / 2, work.bottom - gap };
  if (!fromClock || (!hidden && IntersectRect(&both, &at, &room))) {
    at.left = room.left - w - gap >= work.left ? room.left - w - gap : room.right + gap + w <= work.right ? room.right + gap : mouse.x + gap;
    at.top = fromClock ? at.top : mouse.y - h / 2;
  }
  panelAt.x = std::clamp<LONG>(at.left, work.left + gap, std::max<LONG>(work.left + gap, work.right - w - gap));
  panelTop = work.top + gap;
  panelAt.y = std::clamp<LONG>(at.top, panelTop, std::max<LONG>(panelTop, work.bottom - h - gap)) + h;
  menuOpen = true;
  readLookPictures();
  readTiles(true);
  drawPanel();
  ShowWindow(panel, SW_SHOWNOACTIVATE);
  raisePanel();
  SetForegroundWindow(panel); // it closes when something else is used
  restMusic(); // look at what plays; last, because the first time Windows loads its part for that, which would hold the panel up
}

static int lastRow() { return std::max(0, ((int)shelf.size() + (tab == TAB_OWN ? 1 : 0) - 1) / 4); }
static void slideTo(int id, int value) {
  if (id == MUSIC_BAR || id == AROUND_BAR) { soundVolume[id - MUSIC_BAR] = std::clamp(value, 0, 100); return drawPanel(); }
  value = (int)std::lround(value / 5.0) * 5;
  if (id == SIZE_BAR ? value == size : value == opacity) return;
  if (id == SIZE_BAR) setSize(std::clamp(value, 50, 300)); else setOpacity(value);
}
static void slideAt(LPARAM l) {
  float part = std::clamp((GET_X_LPARAM(l) / cardScale() - BAR_FROM) / (BAR_TO - BAR_FROM), 0.f, 1.f);
  if (sliding == MUSIC_BAR || sliding == AROUND_BAR) return slideTo(sliding, (int)std::lround(part * 100));
  slideTo(sliding, sliding == SIZE_BAR ? (int)std::lround(50 + part * 250) : (int)std::lround(20 + part * 80));
}
static void pressPanel(int id) {
  if (isBar(id)) return;
  if (id == BACK) { const bool only = writing; turnPage(writing || page != RARE ? DOING : SETTINGS); if (only) tab = TAB_OWN, fillShelf(); }
  else if (id == NEW_OWN) { lengths = false; startWriting(); }
  else if (id == USE_OWN) { if (useWritten()) { stopWriting(true); tab = TAB_OWN; fillShelf(); } }
  else if (id >= MOTION_1) { if (const auto all = motions(); id - MOTION_1 < (int)all.size()) { byHand = true; chosenEmoji = all[id - MOTION_1].emoji; } }
  else if (id == MORE || id == TO_SETTINGS) turnPage(id == MORE ? RARE : SETTINGS);
  else if (id >= TAB_1 && id < TAB_1 + TABS) { tab = id - TAB_1; fillShelf(); }
  else if (id >= TILE_1 && id < TILE_1 + (int)shelf.size()) doAct(shelf[id - TILE_1]);
  else if (id == PICK_LENGTH) lengths = !lengths;
  else if (id == TIMER) { lengths = false; press(id); }
  else if (id == WAVE || id == HEART || (id >= SHORT_FOCUS && id <= MORE_TIME)) press(id);
  else if (id == MUSIC_ON || id == AROUND_ON) pressSound(id - MUSIC_ON);
  else if (id >= SONG_BACK && id <= SONG_NEXT) { if (id == SONG_PLAY) restPaused = false; pressMedia(id == SONG_BACK ? MEDIA_BACK : id == SONG_NEXT ? MEDIA_NEXT : MEDIA_TOGGLE); }
  else if (id == LESS_MUSIC || id == MORE_MUSIC) { restEvery = std::clamp(restEvery + (id == MORE_MUSIC ? 1 : -1), 5, 60); keep(L"every", restEvery); }
  else if (id == OPEN_SITE) { choose(OPEN_SITE); return closePanel(); } // first, while the panel is still the window in use
  else if (id == USE || id == SIGN || id == QUIT) { closePanel(); return choose(id); }
  else { choose(id); if (id == THROUGH) throughNow = through; }
  drawPanel();
}
static LRESULT CALLBACK handlePanel(HWND hwnd, UINT message, WPARAM w, LPARAM l) {
  switch (message) {
    case WM_ACTIVATE: if (LOWORD(w) == WA_INACTIVE && !(writing && (HWND)l == writer)) closePanel(); return 0;
    case WM_MOUSEACTIVATE: if (writing) return MA_NOACTIVATE; break; // the words keep the keyboard
    case WM_SETCURSOR: SetCursor(LoadCursorW(nullptr, under ? IDC_HAND : IDC_ARROW)); return TRUE;
    case WM_LBUTTONDOWN: {
      int id = buttonAt(l);
      if (isBar(id)) { sliding = id; SetCapture(hwnd); slideAt(l); }
      return 0;
    }
    case WM_MOUSEMOVE: {
      if (sliding) { slideAt(l); return 0; }
      int now = buttonAt(l);
      if (now != under || marked) { under = now; marked = 0; drawPanel(); }
      TRACKMOUSEEVENT leave = { sizeof leave, TME_LEAVE, hwnd, 0 };
      TrackMouseEvent(&leave);
      return 0;
    }
    case WM_MOUSELEAVE: if (under) { under = 0; drawPanel(); } return 0;
    case WM_LBUTTONUP:
      if (sliding) ReleaseCapture();
      else if (int id = buttonAt(l)) pressPanel(id);
      return 0;
    case WM_MOUSEWHEEL: {
      static int rolled = 0; // a touchpad sends many small parts of one step
      rolled += GET_WHEEL_DELTA_WPARAM(w);
      const int steps = rolled / WHEEL_DELTA;
      rolled %= WHEEL_DELTA;
      if (steps && page == DOING && !lengths) {
        if (writing) motionRow = std::clamp(motionRow - steps, 0, (int)std::ceil(motionsHidden() / SHELF_STEP)); else shelfRow = std::clamp(shelfRow - steps, 0, lastRow());
        under = marked = 0; drawPanel();
      }
      return 0;
    }
    case WM_CAPTURECHANGED: if (sliding) { sliding = 0; keep(L"size", size); keep(L"opacity", opacity); keep(L"music", soundVolume[MUSIC]); keep(L"around", soundVolume[AROUND]); drawPanel(); } return 0;
    case WM_KEYDOWN: {
      if (w == VK_ESCAPE) { if (page == RARE || page != firstPage) pressPanel(BACK); else closePanel(); return 0; }
      int at = -1, count = (int)buttons.size(), step = w == VK_LEFT ? -1 : w == VK_RIGHT ? 1 : 0;
      for (int i = 0; i < count; i++) if (buttons[i].id == marked) at = i;
      if (step && marked == SIZE_BAR) slideTo(marked, size + step * 5);
      else if (step && marked == OPACITY_BAR) slideTo(marked, opacity + step * 5);
      else if (step && isBar(marked)) { slideTo(marked, soundVolume[marked - MUSIC_BAR] + step * 5); keep(marked == MUSIC_BAR ? L"music" : L"around", soundVolume[marked - MUSIC_BAR]); }
      else if ((w == VK_RETURN || w == VK_SPACE) && marked) pressPanel(marked);
      else if (w == VK_TAB || step || w == VK_UP || w == VK_DOWN) {
        bool back = w == VK_LEFT || w == VK_UP || (w == VK_TAB && GetKeyState(VK_SHIFT) < 0);
        const int on = marked - TILE_1, to = on + (back ? -1 : 1) * (w == VK_UP || w == VK_DOWN ? 4 : 1);
        if (on >= 0 && marked < TILE_1 + (int)shelf.size() && to >= 0 && to < (int)shelf.size()) { marked = TILE_1 + to; shelfRow = to / 4; } // also to those that don't show yet
        else if (count) marked = buttons[at < 0 ? (back ? count - 1 : 0) : (at + (back ? count - 1 : 1)) % count].id;
        drawPanel();
      }
      return 0;
    }
  }
  return DefWindowProcW(hwnd, message, w, l);
}
