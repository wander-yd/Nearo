// The music app in use on this computer, YouTube Music in a browser or Spotify for example: what plays, and
// the buttons that a keyboard has too. Windows' own media controls tell this. What plays is only shown
// here; it is never sent or kept. A thread of its own asks, and only while somebody wants to know.
#pragma once
#include <winrt/Windows.Media.Control.h>

enum { SAID_MEDIA = SAID_ROOM + 1 }; // to `ears`: w is a Playing; the text is the title, a tab and the artist
enum Playing { NO_MUSIC, PAUSED, PLAYING };
enum MediaPress { MEDIA_TOGGLE = 1, MEDIA_PLAY = 2, MEDIA_PAUSE = 4, MEDIA_BACK = 8, MEDIA_NEXT = 16 };
static Playing playing = NO_MUSIC;
static wstring songTitle, songArtist;
static HANDLE mediaWake;                       // a button, or somebody wants to know from now on
static std::atomic<int> mediaPress{ 0 };       // MediaPress bits still to be done
static std::atomic<bool> mediaWatched{ false }; // look every second

static void keepMedia() {
  winrt::init_apartment();
  using namespace winrt::Windows::Media::Control;
  using Status = GlobalSystemMediaTransportControlsSessionPlaybackStatus;
  GlobalSystemMediaTransportControlsSessionManager all{ nullptr };
  wstring told;
  while (!leaving) {
    WaitForSingleObject(mediaWake, mediaWatched ? 1000 : INFINITE);
    if (leaving) return;
    int pressed = mediaPress.exchange(0);
    Playing now = NO_MUSIC;
    wstring words;
    try {
      if (!all) all = GlobalSystemMediaTransportControlsSessionManager::RequestAsync().get();
      auto one = all.GetCurrentSession();
      for (auto other : all.GetSessions()) if (other.GetPlaybackInfo().PlaybackStatus() == Status::Playing && (!one || one.GetPlaybackInfo().PlaybackStatus() != Status::Playing)) one = other;
      if (one) {
        if (pressed & MEDIA_TOGGLE) one.TryTogglePlayPauseAsync().get();
        if (pressed & MEDIA_PLAY) one.TryPlayAsync().get();
        if (pressed & MEDIA_PAUSE) one.TryPauseAsync().get();
        if (pressed & MEDIA_BACK) one.TrySkipPreviousAsync().get();
        if (pressed & MEDIA_NEXT) one.TrySkipNextAsync().get();
        if (pressed) Sleep(300); // the app needs a moment to say what it did
        auto status = one.GetPlaybackInfo().PlaybackStatus();
        if (status != Status::Closed) now = status == Status::Playing || status == Status::Changing ? PLAYING : PAUSED;
        auto song = one.TryGetMediaPropertiesAsync().get();
        if (song) words = wstring(song.Title()) + L"\t" + wstring(song.Artist());
      }
    } catch (...) { all = nullptr; } // the app has just closed, or Windows started its part again
    wstring news_ = std::to_wstring(now) + words;
    if (news_ != told || pressed) { told = news_; tell(SAID_MEDIA, now, words); }
  }
}
static void pressMedia(int what) { mediaPress |= what; SetEvent(mediaWake); }

// ---- Music that stops for a break: the same rule as quiet() in public/turns.js.
static int restBreaks = 0, restSmall = 0, restEvery = 14, restStop = 1; // the last two in minutes
static bool restNow() {
  long long now = nowMs(), minute = 60000, from = me.up ? me.up : me.from;
  Timer timer = timerOf(me);
  if (timer == RESTING) return restBreaks;
  if (timer != FOCUSING || !restSmall || !from || now < from) return false;
  long long round = (restEvery + restStop) * minute, begun = now - (now - from) % round;
  if (!me.up && me.end - (begun + round) < 5 * minute) return false; // right before the break it would come back for a moment only
  return now >= begun + restEvery * minute;
}
static bool restPaused = false; // Nearo stopped the music, so Nearo starts it again
static ULONGLONG restPausedAt = 0;
static void restMusic() { // every second
  static bool before = false;
  bool now = restNow();
  if (now != before) {
    before = now;
    if (now && playing == PLAYING) { restPaused = true; restPausedAt = GetTickCount64(); pressMedia(MEDIA_PAUSE); }
    if (!now && restPaused) { restPaused = false; if (playing == PAUSED) pressMedia(MEDIA_PLAY); }
  }
  // Somebody started it during the break: from then on it is theirs.
  if (restPaused && playing != PAUSED && GetTickCount64() - restPausedAt > 4000) restPaused = false;
  bool watch = menuOpen || ((restBreaks || restSmall) && timerOf(me) != IDLE);
  if (watch != mediaWatched) { mediaWatched = watch; if (watch) SetEvent(mediaWake); }
}
