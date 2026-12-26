// The panel that opens on a right click or from the icon next to the clock: pictures for the looks,
// sliders, switches, and the rare things behind the three dots. Drawn like the card (card.h), whose
// buttons it shares, because the card is never open at the same time.
#pragma once

static HWND panel;
static bool panelMore = false;    // the rare things are showing
static int marked = 0;            // the button chosen with the keyboard
static bool throughNow = false;   // clicks started to pass while it was open
static ULONGLONG panelClosed = 0;
static POINT panelAt;             // its left and lower edge: it stays where it opened, so a slider never runs away from the mouse
static LONG panelTop;             // as high as it may reach
static ComPtr<IWICBitmap> lookPictures[3];
static float panelHeight() { return panelMore ? 426.f + (restSmall ? 38 : 0) : 432.f + (songNow.empty() ? 0 : 16) + (playing == NO_MUSIC ? 0 : 60); }

enum { SIZE_BAR = 90, OPACITY_BAR, MORE, BACK, SONG_BACK, SONG_PLAY, SONG_NEXT, LESS_MUSIC, MORE_MUSIC, MUSIC_BAR, AROUND_BAR, MUSIC_ON, AROUND_ON };
static bool isBar(int id) { return id == SIZE_BAR || id == OPACITY_BAR || id == MUSIC_BAR || id == AROUND_BAR; }
static const float PANEL_W = 284, BAR_FROM = 46, BAR_TO = 218;

// Lines on a grid of 24 by 24: "x y x y|x y x y"
static const char
  *ICON_SIZE = "4 14 4 20 10 20|20 10 20 4 14 4|4 20 11 13|20 4 13 11",
  *ICON_OPACITY = "12 3.5 12.3 3.8 12.9 4.5 13.9 5.7 15 7.1 16.1 8.8 17.1 10.5 17.7 12.3 18 14 17.8 15.6 17.2 17 16.2 18.2 15 19.2 13.6 19.8 12 20 10.4 19.8 9 19.2 7.8 18.2 6.8 17 6.2 15.6 6 14 6.3 12.3 6.9 10.5 7.9 8.8 9 7.1 10.1 5.7 11.1 4.5 11.7 3.8 12 3.5|12 4 12 20|12 9 16 11|12 13 18 14|12 17 16.5 17",
  *ICON_SAVER = "13 2.5 5 13.5 11 13.5 10 21.5 18 10.5 12 10.5 13 2.5",
  *ICON_LOCK = "9 3 15 3|10 3 10 9 7 13 17 13 14 9 14 3|12 13 12 21",
  *ICON_THROUGH = "5 4 5.9 6.2|7 9.1 7.9 11.4|9 14.3 9.9 16.5|11 16.6 11.8 14.3|13.6 12.1 15.9 11.3|17.2 10.1 15 9|12.3 7.6 10.1 6.6|7.3 5.2 5.2 4.1|15 15 19 19",
  *ICON_FULL = "4 9 4 4 9 4|20 9 20 4 15 4|4 15 4 20 9 20|20 15 20 20 15 20",
  *ICON_FRONT = "4 9 4 20 15 20 15 16|9 4 20 4 20 15 9 15 9 4",
  *ICON_CORNER = "5 5 17 17|17 9 17 17 9 17",
  *ICON_USE = "5 20 5 13|12 20 12 5|19 20 19 10",
  *ICON_START = "12 3 12 11|7.5 6 5.5 8.5 5 12 6.5 16 9.5 18.5 12 19 14.5 18.5 17.5 16 19 12 18.5 8.5 16.5 6",
  *ICON_TILT = "4 20 20 20|4 20 17 7|12 7 17 7 17 12|11 20 10.6 17.6 9.4 15",
  *ICON_APP = "4 5 20 5 20 19 4 19 4 5|10 9 15 12 10 15 10 9",
  *ICON_NOTE = "9 18 9 5 19 3 19 16|9 18 8 20 6 20.5 4 19.5 4 17.5 6 16 9 16.5|19 16 18 18 16 18.5 14 17.5 14 15.5 16 14 19 14.5",
  *ICON_RAIN = "7 15 4.5 13.8 3.5 11.5 4.5 9.2 7 8 8.5 5 11.5 3.5 14.8 4.3 16.8 7.3 19.5 8.3 20.5 11 19.6 13.6 17 15|8 17.5 7 20.5|12 17.5 11 20.5|16 17.5 15 20.5",
  *ICON_SKY = "8 19 5.5 18 4.5 15.8 5.5 13.6 8 12.8 9.5 10.3 12.3 9.5 15 10.6 16.2 13 18.8 13.6 20 15.8 19 18 16.8 19 8 19|6.6 10.2 6.9 8 8.4 6.4 10.5 6 12.6 6.8|9.8 3.5 9.8 2.5|4.9 4.6 4.1 3.8|3 9 2 9|14.6 4.6 15.4 3.8",
  *ICON_CUP = "5 9 17 9 17 15 15 19 7 19 5 15 5 9|17 11 20 11 20 15 17 15|9 3 9 6|13 3 13 6",
  *ICON_PAUSES = "4 8 4 16|8 5 8 19|12 9 12 15|16 12 16 12.1|20 5 20 19",
  *ICON_SIGN = "14 4 19 4 19 20 14 20|4 12 14 12|10 8 14 12 10 16",
  *ICON_QUIT = "6 6 18 18|18 6 6 18",
  *ICON_BACK = "15 5 8 12 15 19",
  *ICON_TICK = "5 12.5 9.5 17 19 7";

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
static void ring(const Pen &pen, D2D1_RECT_F at, UINT32 rgb) {
  if (!pen.ink) return;
  ComPtr<ID2D1SolidColorBrush> brush;
  pen.ink->CreateSolidColorBrush(colour(rgb), &brush);
  pen.ink->DrawRoundedRectangle(D2D1::RoundedRect(D2D1::RectF(at.left + 1, at.top + 1, at.right - 1, at.bottom - 1), 10, 10), brush.Get(), 2);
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

static void layOutPanel(ID2D1RenderTarget *ink) {
  Pen pen = { ink };
  const UINT32 LIGHT = 0xf5e8d5, WARM = 0xe0a066, DARK = 0x251b15;
  const float P = 12, W = PANEL_W;
  buttons.clear();
  pen.box(D2D1::RectF(0, 0, W, panelHeight()), 16, DARK, .97f);
  auto place_ = [&](int id, D2D1_RECT_F at) { buttons.push_back({ id, at }); };
  auto end = [&] { for (auto &one : buttons) if (one.id == marked) ring(pen, one.at, LIGHT); };

  if (panelMore) {
    float y = P;
    auto row = [&](int id, const char *lines, const wchar_t *name, bool on = false) {
      D2D1_RECT_F at = D2D1::RectF(P, y, W - P, y + 38);
      place_(id, at);
      if (under == id) pen.box(at, 10, LIGHT, .16f);
      icon(pen, lines, P + 10, y + 8, LIGHT);
      pen.text(name, D2D1::RectF(P + 44, y, W - P - 40, y + 38), 14, LIGHT);
      if (on) icon(pen, ICON_TICK, W - P - 32, y + 8, WARM);
      y += 38;
    };
    auto line = [&] { pen.box(D2D1::RectF(P + 4, y + 4, W - P - 4, y + 5), 0, LIGHT, .15f); y += 10; };
    row(BACK, ICON_BACK, T(L"更多"));
    line();
    row(FRONT, ICON_FRONT, T(L"一直在最上面"), front);
    row(HIDE_FULL, ICON_FULL, T(L"全螢幕時藏起來"), hideFull);
    row(STARTUP, ICON_START, T(L"開機時打開"), startsWithWindows());
    row(REST_BREAKS, ICON_CUP, T(L"休息時音樂停"), restBreaks);
    row(REST_SMALL, ICON_PAUSES, T(L"專注中小停頓"), restSmall);
    if (restSmall) { // so many minutes of music, then a short pause
      for (int i = 0; i < 2; i++) {
        D2D1_RECT_F at = i ? D2D1::RectF(W - P - 40, y + 3, W - P - 6, y + 35) : D2D1::RectF(P + 44, y + 3, P + 78, y + 35);
        int id = i ? MORE_MUSIC : LESS_MUSIC;
        place_(id, at);
        pen.box(at, 9, LIGHT, under == id ? .22f : .13f);
        pen.text(i ? L"＋" : L"－", at, 14, LIGHT, true);
      }
      pen.text(fill(T(L"每 {} 分鐘"), std::to_wstring(restEvery)), D2D1::RectF(P + 80, y, W - P - 42, y + 38), 13, LIGHT, true);
      y += 38;
    }
    row(CORNER, ICON_CORNER, T(L"回到右下角"));
    row(USE, ICON_USE, T(L"用量"));
    line();
    row(SIGN, ICON_SIGN, linked == SIGNED_OUT ? T(L"登入") : T(L"登出"));
    row(QUIT, ICON_QUIT, T(L"關閉"));
    return end();
  }

  const float third = (W - 2 * P - 16) / 3;
  const wchar_t *names[] = { T(L"沒有牆"), T(L"整間"), T(L"兩個人") };
  for (int i = 0; i < 3; i++) {
    float x = P + i * (third + 8);
    D2D1_RECT_F at = D2D1::RectF(x, 12, x + third, 98);
    bool on = look == looks[i];
    place_(LOOK + i, at);
    pen.box(at, 11, on ? WARM : LIGHT, on || under == LOOK + i ? .22f : .13f);
    if (on) ring(pen, at, WARM);
    ComPtr<ID2D1Bitmap> picture;
    if (ink && lookPictures[i] && SUCCEEDED(ink->CreateBitmapFromWicBitmap(lookPictures[i].Get(), nullptr, &picture))) {
      D2D1_SIZE_U all = picture->GetPixelSize();
      float k = std::min((third - 8) / all.width, 56.f / all.height), w = all.width * k, h = all.height * k, left = x + (third - w) / 2, top = 18 + (56 - h) / 2;
      ink->DrawBitmap(picture.Get(), D2D1::RectF(left, top, left + w, top + h), 1, D2D1_BITMAP_INTERPOLATION_MODE_LINEAR);
    }
    pen.text(names[i], D2D1::RectF(x, 75, x + third, 95), 13, LIGHT, true);
  }
  auto playMark = [&](float m, float c, bool plays, UINT32 rgb) { // in a square of 32 around m, c
    if (plays) { pen.box(D2D1::RectF(m - 6, c - 6, m - 2, c + 6), 1, rgb); pen.box(D2D1::RectF(m + 2, c - 6, m + 6, c + 6), 1, rgb); }
    else pen.shape({ { m - 4, c - 7 }, { m + 7, c }, { m - 4, c + 7 } }, rgb);
  };
  auto slider = [&](int id, const char *lines, int value, int from, int to, float y, int button = 0, bool plays = false) {
    place_(id, D2D1::RectF(P, y, button ? BAR_TO + 8 : W - P, y + 40));
    icon(pen, lines, P + 2, y + 9, LIGHT);
    float at = BAR_FROM + (BAR_TO - BAR_FROM) * std::clamp((value - from) / float(to - from), 0.f, 1.f), middle = y + 20, knob = under == id || sliding == id ? 10.f : 9.f;
    pen.box(D2D1::RectF(BAR_FROM, middle - 3, BAR_TO, middle + 3), 3, LIGHT, .23f);
    pen.box(D2D1::RectF(BAR_FROM, middle - 3, at, middle + 3), 3, WARM);
    pen.box(D2D1::RectF(at - knob, middle - knob, at + knob, middle + knob), knob, LIGHT);
    if (!button) return pen.text(std::to_wstring(value) + L"%", D2D1::RectF(BAR_TO + 14, y, W - 6, y + 40), 14, LIGHT);
    D2D1_RECT_F on = D2D1::RectF(W - P - 32, y + 4, W - P, y + 36);
    place_(button, on);
    pen.box(on, 9, plays ? WARM : LIGHT, plays ? 1 : under == button ? .22f : .13f);
    playMark(W - P - 16, y + 20, plays, plays ? DARK : LIGHT);
  };
  slider(SIZE_BAR, ICON_SIZE, size, 50, 300, 104);
  slider(OPACITY_BAR, ICON_OPACITY, opacity, 20, 100, 144);
  icon(pen, ICON_TILT, P + 2, 193, LIGHT);
  const wchar_t *heights[] = { T(L"低"), T(L"中"), T(L"高") };
  for (int i = 0; i < 3; i++) {
    const float wide_ = (W - P - BAR_FROM + 9 - 12) / 3, x = BAR_FROM - 9 + i * (wide_ + 6);
    D2D1_RECT_F at = D2D1::RectF(x, 188, x + wide_, 220);
    bool on = tilt == (i == 0 ? 20 : i == 1 ? 35 : 50);
    place_(TILT_LOW + i, at);
    pen.box(at, 9, on ? WARM : LIGHT, on ? 1 : under == TILT_LOW + i ? .22f : .13f);
    pen.text(heights[i], at, 13, on ? DARK : LIGHT, true);
  }
  auto toggle = [&](int i, int id, const char *lines, const wchar_t *name, bool on) {
    const float fourth = (W - 2 * P - 24) / 4, x = P + i * (fourth + 8);
    D2D1_RECT_F at = D2D1::RectF(x, 230, x + fourth, 288);
    place_(id, at);
    pen.box(at, 11, on ? WARM : LIGHT, on ? 1 : under == id ? .22f : .13f);
    icon(pen, lines, x + fourth / 2 - 11, 237, on ? DARK : LIGHT);
    pen.text(name, D2D1::RectF(x - 4, 262, x + fourth + 4, 282), 13, on ? DARK : LIGHT, true);
  };
  // Nearo's own music and surroundings
  slider(MUSIC_BAR, ICON_NOTE, soundVolume[MUSIC], 0, 100, 294, MUSIC_ON, soundOn[MUSIC] && !soundRests[MUSIC]);
  const float named = songNow.empty() ? 0.f : 16.f;
  if (named) pen.text(songNow, D2D1::RectF(BAR_FROM, 328, W - P - 36, 346), 12, LIGHT, false, false, .65f);
  slider(AROUND_BAR, ICON_RAIN, soundVolume[AROUND], 0, 100, 334 + named, AROUND_ON, soundOn[AROUND] && !soundRests[AROUND]);
  if (playing != NO_MUSIC) { // the song, and the buttons of a keyboard
    const float y = 376 + named;
    icon(pen, ICON_APP, P + 2, y + 10, LIGHT);
    const float to = W - P - 108;
    pen.text(songTitle.empty() ? T(L"音樂") : songTitle, songArtist.empty() ? D2D1::RectF(P + 32, y, to, y + 44) : D2D1::RectF(P + 32, y + 2, to, y + 23), 13, LIGHT);
    pen.text(songArtist, D2D1::RectF(P + 32, y + 22, to, y + 41), 12, LIGHT, false, false, .65f);
    for (int i = 0; i < 3; i++) {
      int id = SONG_BACK + i;
      float x = W - P - 104 + i * 36.f, m = x + 16, c = y + 22;
      D2D1_RECT_F at = D2D1::RectF(x, y + 6, x + 32, y + 38);
      place_(id, at);
      pen.box(at, 9, i == 1 ? WARM : LIGHT, i == 1 ? 1 : under == id ? .22f : .13f);
      UINT32 rgb = i == 1 ? DARK : LIGHT;
      if (i == 1) playMark(m, c, playing == PLAYING, rgb);
      else { float d = i ? 1.f : -1.f; pen.shape({ { m - 5 * d, c - 6 }, { m + 3 * d, c }, { m - 5 * d, c + 6 } }, rgb); pen.box(D2D1::RectF(m + 4 * d - 1, c - 6, m + 4 * d + 1, c + 6), 0, rgb); }
    }
  }
  const float low = panelHeight() - 56;
  toggle(0, SAVER, ICON_SAVER, T(L"省電"), saver);
  toggle(1, LOCK, ICON_LOCK, T(L"固定"), locked);
  toggle(2, THROUGH, ICON_THROUGH, T(L"穿過"), through);
  toggle(3, SKY, ICON_SKY, T(L"天氣"), sky);
  D2D1_RECT_F open_ = D2D1::RectF(P, low, W - P - 52, low + 44), more = D2D1::RectF(W - P - 44, low, W - P, low + 44);
  place_(OPEN_SITE, open_);
  pen.box(open_, 11, under == OPEN_SITE ? 0xf0b878 : WARM);
  pen.text(T(L"打開 Nearo"), open_, 14, DARK, true, true);
  place_(MORE, more);
  pen.box(more, 11, LIGHT, under == MORE ? .22f : .13f);
  for (int i = -1; i <= 1; i++) pen.box(D2D1::RectF(W - P - 24 + i * 7, low + 20, W - P - 20 + i * 7, low + 24), 2, LIGHT);
  end();
}

static void drawPanel() {
  if (!menuOpen || !openPaper()) return;
  POINT at = { panelAt.x, std::max(panelTop, panelAt.y - (LONG)std::ceil(panelHeight() * cardScale())) };
  present(panel, at, PANEL_W, panelHeight(), layOutPanel);
}
static void raisePanel() { if (menuOpen) SetWindowPos(panel, HWND_TOPMOST, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE); }
static void closePanel() {
  if (!menuOpen) return;
  menuOpen = false; sliding = under = marked = 0;
  panelClosed = GetTickCount64();
  ShowWindow(panel, SW_HIDE);
  paper.Reset(); letters.Reset();
  for (auto &one : lookPictures) one.Reset();
  if (throughNow && through) announce(T(L"按住 Ctrl 就點得到小屋"));
  throughNow = false;
}
// Beside the room, so that the room stays in sight. From the clock: above the icon, if the room isn't there.
static void openPanel(bool fromClock) {
  if (fromClock && GetTickCount64() - panelClosed < 300) return; // this click has just closed it
  showCard(false);
  POINT mouse;
  GetCursorPos(&mouse);
  MONITORINFO info = { sizeof info };
  GetMonitorInfoW(MonitorFromPoint(mouse, MONITOR_DEFAULTTONEAREST), &info);
  RECT work = info.rcWork, room = roomDrawn(), both;
  panelMore = false;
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
  drawPanel();
  ShowWindow(panel, SW_SHOWNOACTIVATE);
  raisePanel();
  SetForegroundWindow(panel); // it closes when something else is used
  restMusic(); // look at what plays; last, because the first time Windows loads its part for that, which would hold the panel up
}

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
  if (id == MORE || id == BACK) { panelMore = id == MORE; under = marked = 0; }
  else if (id == MUSIC_ON || id == AROUND_ON) pressSound(id - MUSIC_ON);
  else if (id >= SONG_BACK && id <= SONG_NEXT) { if (id == SONG_PLAY) restPaused = false; pressMedia(id == SONG_BACK ? MEDIA_BACK : id == SONG_NEXT ? MEDIA_NEXT : MEDIA_TOGGLE); }
  else if (id == LESS_MUSIC || id == MORE_MUSIC) { restEvery = std::clamp(restEvery + (id == MORE_MUSIC ? 1 : -1), 5, 60); keep(L"every", restEvery); }
  else if (id == OPEN_SITE) { choose(id); return closePanel(); } // first, while the panel is still the window in use
  else if (id == USE || id == SIGN || id == QUIT) { closePanel(); return choose(id); }
  else { choose(id); if (id == THROUGH) throughNow = through; }
  drawPanel();
}
static LRESULT CALLBACK handlePanel(HWND hwnd, UINT message, WPARAM w, LPARAM l) {
  switch (message) {
    case WM_ACTIVATE: if (LOWORD(w) == WA_INACTIVE) closePanel(); return 0;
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
    case WM_CAPTURECHANGED: if (sliding) { sliding = 0; keep(L"size", size); keep(L"opacity", opacity); keep(L"music", soundVolume[MUSIC]); keep(L"around", soundVolume[AROUND]); drawPanel(); } return 0;
    case WM_KEYDOWN: {
      if (w == VK_ESCAPE) { if (panelMore) pressPanel(BACK); else closePanel(); return 0; }
      int at = -1, count = (int)buttons.size(), step = w == VK_LEFT ? -1 : w == VK_RIGHT ? 1 : 0;
      for (int i = 0; i < count; i++) if (buttons[i].id == marked) at = i;
      if (step && marked == SIZE_BAR) slideTo(marked, size + step * 5);
      else if (step && marked == OPACITY_BAR) slideTo(marked, opacity + step * 5);
      else if (step && isBar(marked)) { slideTo(marked, soundVolume[marked - MUSIC_BAR] + step * 5); keep(marked == MUSIC_BAR ? L"music" : L"around", soundVolume[marked - MUSIC_BAR]); }
      else if ((w == VK_RETURN || w == VK_SPACE) && marked) pressPanel(marked);
      else if (w == VK_TAB || step || w == VK_UP || w == VK_DOWN) {
        bool back = w == VK_LEFT || w == VK_UP || (w == VK_TAB && GetKeyState(VK_SHIFT) < 0);
        if (count) marked = buttons[at < 0 ? (back ? count - 1 : 0) : (at + (back ? count - 1 : 1)) % count].id;
        drawPanel();
      }
      return 0;
    }
  }
  return DefWindowProcW(hwnd, message, w, l);
}
