// Writing a status of your own in the panel, as in Nearo itself (#own-form in public/index.html). The panel is only a
// picture, so the text is typed in a small window of Windows' own over it: that way every keyboard and input method works.
#pragma once
#include <regex>

static bool writing = false, byHand = false; // the form is open; what you are seen doing was picked and no longer follows the words
static wstring typed, chosenEmoji;
static HWND writer, field;
static HFONT fieldFont;
static WNDPROC usualField;
static const float FIELD_L = 72, FIELD_T = 64, FIELD_R = 288, FIELD_B = 112; // on the panel
static int motionRow = 0; // the row of motions at the top

static std::map<wstring, wstring> fits; // emoji -> what you are seen doing. Both come from Nearo when it connects, see `fitting` in public/status.js
static std::vector<std::pair<wstring, std::wregex>> meanings;
static void useFitting(const JsonObject &from) {
  std::map<wstring, wstring> next;
  std::vector<std::pair<wstring, std::wregex>> all;
  if (JsonObject does = partOf(from, L"does")) for (auto one : does) next[wstring(one.Key())] = textIn(does, one.Key().c_str());
  if (from.HasKey(L"meanings") && from.Lookup(L"meanings").ValueType() == JsonValueType::Array) for (auto one : from.GetNamedArray(L"meanings")) {
    if (one.ValueType() != JsonValueType::Array) continue;
    winrt::Windows::Data::Json::JsonArray pair_ = one.GetArray();
    try { all.push_back({ wstring(pair_.GetStringAt(0)), std::wregex(wstring(pair_.GetStringAt(1)), std::regex::ECMAScript | std::regex::icase) }); } catch (...) {} // one that this program can't read
  }
  if (!next.empty()) fits.swap(next);
  if (!all.empty()) meanings.swap(all);
}
static wstring doesFor(const wstring &emoji) { auto found = fits.find(emoji); return found == fits.end() ? L"here" : found->second; }

// What can go with your words: something to be seen doing, and the emoji that stands for it. As `motions` in public/status.js.
struct Motion { wstring kind, emoji; const wchar_t *name; };
static std::vector<Motion> motions() {
  std::vector<Motion> all;
  for (auto &one : statuses) {
    const wstring kind = one.kind;
    if (kind == L"sleep" || kind == L"out" || (timerOf(me) == FOCUSING && !fitsFocus(kind))) continue;
    all.push_back({ kind, kind == L"here" ? L"💬" : kind == L"write" ? L"✏️" : one.emoji, one.name });
  }
  return all;
}
static void showMotion() { // the one that the words chose comes into sight
  const auto all = motions();
  for (int i = 0; i < (int)all.size(); i++) if (all[i].kind == doesFor(chosenEmoji)) motionRow = i / 4;
}

static wstring trimmed(const wstring &text) {
  const size_t from = text.find_first_not_of(L" \t\u3000"), to = text.find_last_not_of(L" \t\u3000");
  return from == wstring::npos ? L"" : text.substr(from, to - from + 1);
}
static unsigned signAt(const wstring &text, size_t at, size_t &long_) {
  const bool two = at + 1 < text.size() && (text[at] & 0xfc00) == 0xd800 && (text[at + 1] & 0xfc00) == 0xdc00;
  long_ = two ? 2 : 1;
  return two ? 0x10000u + ((text[at] & 0x3ffu) << 10) + (text[at + 1] & 0x3ffu) : text[at];
}
static bool isEmoji(unsigned c) { return (c >= 0x1f000 && c < 0x1fc00) || (c >= 0x2300 && c < 0x2400) || (c >= 0x2600 && c < 0x27c0) || c == 0x2b50 || c == 0x2b55; }
static wstring firstEmoji(const wstring &words) { // of words that are nothing but emoji
  wstring first;
  bool ended = false, joined = false;
  for (size_t at = 0, long_; at < words.size(); at += long_) {
    const unsigned c = signAt(words, at, long_);
    const bool part = c == 0xfe0f || c == 0x200d || (c >= 0x1f3fb && c <= 0x1f3ff);
    const bool flag = c >= 0x1f1e6 && c <= 0x1f1ff && first.size() == 2 && first[0] == 0xd83c && first[1] >= 0xdde6; // two letters are one flag
    if (c != L' ' && !part && !isEmoji(c)) return L"";
    if (c == L' ' || (!first.empty() && !part && !joined && !flag)) ended = !first.empty();
    if (!ended && c != L' ') first += words.substr(at, long_);
    joined = c == 0x200d;
  }
  return first;
}
static wstring emojiFor(const wstring &words) {
  if (wstring one = firstEmoji(words); !one.empty()) return one;
  for (auto &[emoji, meaning] : meanings) if (std::regex_search(words, meaning)) return emoji;
  return L"💬";
}

// The page keeps the list of what you wrote, and may not be open now: until it has something, it is told again.
static void sendWritten() {
  wstring all;
  for (auto &one : unsaid) all += (all.empty() ? L"" : L",") + ownText({ one.kind, one.emoji, one.words, L"" });
  if (!all.empty()) send(L"{\"wrote\":[" + all + L"]}");
}
static void mergeWritten() { // after the page handed over its list
  std::erase_if(unsaid, [](const Act &one) { return std::any_of(ownActs.begin(), ownActs.end(), [&](const Act &other) { return sameAct(one, other); }); });
  ownActs.insert(ownActs.begin(), unsaid.begin(), unsaid.end());
  if (ownActs.size() > 15) ownActs.resize(15);
  sendWritten();
}

static void drawPanel();
static void pressPanel(int id);
static void leftWriter(HWND to); // in panel.h
static LRESULT CALLBACK handleField(HWND hwnd, UINT message, WPARAM w, LPARAM l) {
  if (message == WM_KEYDOWN && w == VK_RETURN) { pressPanel(USE_OWN); return 0; }
  if (message == WM_KEYDOWN && w == VK_ESCAPE) { pressPanel(BACK); return 0; }
  if (message == WM_MOUSEWHEEL) return SendMessageW(panel, message, w, l);
  if (message == WM_CHAR && (w == L'\r' || w == L'\t' || w == 27)) return 0; // no beep
  LRESULT done = CallWindowProcW(usualField, hwnd, message, w, l);
  if (message == WM_PAINT && !GetWindowTextLengthW(hwnd)) { // what to write here
    HDC on = GetDC(hwnd);
    HGDIOBJ before = SelectObject(on, fieldFont);
    SetBkMode(on, TRANSPARENT);
    SetTextColor(on, RGB(0xc9, 0xb8, 0xa7));
    RECT all;
    GetClientRect(hwnd, &all);
    all.left += 3;
    DrawTextW(on, T(L"在做什麼"), -1, &all, DT_SINGLELINE | DT_TOP | DT_NOPREFIX);
    SelectObject(on, before);
    ReleaseDC(hwnd, on);
  }
  return done;
}
static LRESULT CALLBACK handleWriter(HWND hwnd, UINT message, WPARAM w, LPARAM l) {
  switch (message) {
    case WM_CTLCOLOREDIT: {
      static const HBRUSH behind = CreateSolidBrush(RGB(0x40, 0x35, 0x2b)); // the panel's buttons
      SetTextColor((HDC)w, RGB(0xf5, 0xe8, 0xd5));
      SetBkColor((HDC)w, RGB(0x40, 0x35, 0x2b));
      return (LRESULT)behind;
    }
    case WM_COMMAND:
      if (HIWORD(w) == EN_CHANGE && writing) {
        wchar_t text[64];
        GetWindowTextW(field, text, 64);
        const bool wasEmpty = typed.empty();
        typed = text;
        if (wasEmpty != typed.empty()) InvalidateRect(field, nullptr, TRUE);
        if (!byHand) { chosenEmoji = emojiFor(trimmed(typed)); showMotion(); }
        drawPanel();
      }
      return 0;
    case WM_ACTIVATE: if (LOWORD(w) == WA_INACTIVE) leftWriter((HWND)l); else SetFocus(field); return 0;
    case WM_CLOSE: pressPanel(BACK); return 0;
  }
  return DefWindowProcW(hwnd, message, w, l);
}
static void startWriting() {
  HINSTANCE self = GetModuleHandleW(nullptr);
  if (!writer) {
    WNDCLASSW kind = {};
    kind.lpfnWndProc = handleWriter; kind.hInstance = self; kind.lpszClassName = L"NearoWrite";
    kind.hCursor = LoadCursorW(nullptr, IDC_IBEAM); kind.hbrBackground = CreateSolidBrush(RGB(0x40, 0x35, 0x2b));
    RegisterClassW(&kind);
    writer = CreateWindowExW(WS_EX_TOPMOST | WS_EX_TOOLWINDOW, L"NearoWrite", L"Nearo", WS_POPUP, 0, 0, 10, 10, panel, nullptr, self, nullptr);
    field = CreateWindowExW(0, L"EDIT", L"", WS_CHILD | WS_VISIBLE | ES_AUTOHSCROLL, 0, 0, 10, 10, writer, nullptr, self, nullptr);
    if (!writer || !field) return;
    SendMessageW(field, EM_SETLIMITTEXT, 20, 0);
    usualField = (WNDPROC)SetWindowLongPtrW(field, GWLP_WNDPROC, (LONG_PTR)handleField);
  }
  writing = true; byHand = false; motionRow = 0;
  typed.clear();
  chosenEmoji = L"💬";
  SetWindowTextW(field, L"");
  const float k = cardScale();
  if (fieldFont) DeleteObject(fieldFont);
  fieldFont = CreateFontW(-(int)std::lround(16 * k), 0, 0, 0, FW_NORMAL, 0, 0, 0, DEFAULT_CHARSET, 0, 0, CLEARTYPE_QUALITY, 0, L"Microsoft JhengHei UI");
  SendMessageW(field, WM_SETFONT, (WPARAM)fieldFont, FALSE);
  RECT at;
  GetWindowRect(panel, &at);
  const int w = (int)((FIELD_R - FIELD_L - 24) * k), h = (int)std::ceil(24 * k), y = at.top + (int)((FIELD_T + FIELD_B) / 2 * k) - h / 2;
  SetWindowPos(field, nullptr, 0, 0, w, h, SWP_NOZORDER | SWP_NOACTIVATE);
  SetWindowPos(writer, HWND_TOPMOST, at.left + (int)((FIELD_L + 12) * k), y, w, h, SWP_SHOWWINDOW);
  SetForegroundWindow(writer);
  SetFocus(field);
}
static void stopWriting(bool toPanel) {
  if (!writing) return;
  writing = false; // first, so that the panel stays when this window goes
  if (toPanel) SetForegroundWindow(panel);
  ShowWindow(writer, SW_HIDE);
}
static bool useWritten() { // the ✓
  wstring words = trimmed(typed), emoji = chosenEmoji;
  if (words.empty() && emoji == L"💬") return false; // an emoji alone will do, but this one says nothing
  if (wstring first = firstEmoji(words); !first.empty()) { emoji = first; words = trimmed(words.substr(words.find(first) + first.size())); }
  const Act one = { L"custom", emoji, words, doesFor(emoji) };
  for (auto list : { &ownActs, &unsaid }) {
    std::erase_if(*list, [&](const Act &other) { return sameAct(one, other); });
    list->insert(list->begin(), one);
    if (list->size() > 15) list->resize(15);
  }
  keepChoices();
  sendWritten();
  doAct(one);
  return true;
}
