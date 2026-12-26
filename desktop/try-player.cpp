// For try.ps1: a music app that plays nothing, but tells Windows about a song and listens to its buttons.
// The last song and what it is doing stand in player.txt, in the folder it was started in.
#define NOMINMAX
#include <windows.h>
#include <fstream>
#include <systemmediatransportcontrolsinterop.h>
#include <winrt/Windows.Foundation.h>
#include <winrt/Windows.Media.h>
using namespace winrt::Windows::Media;

int WINAPI wWinMain(HINSTANCE self, HINSTANCE, PWSTR asked, int) {
  if (*asked) { // another program made of a browser's parts, with Nearo in its title
    WNDCLASSW kind = {};
    kind.lpfnWndProc = DefWindowProcW; kind.hInstance = self; kind.lpszClassName = L"Chrome_WidgetWin_1"; kind.hbrBackground = (HBRUSH)(COLOR_WINDOW + 1);
    RegisterClassW(&kind);
    CreateWindowW(kind.lpszClassName, L"Nearo - Claude", WS_OVERLAPPEDWINDOW | WS_VISIBLE | WS_MAXIMIZE, 0, 0, 900, 600, nullptr, nullptr, self, nullptr);
    MSG message;
    while (GetMessageW(&message, nullptr, 0, 0) > 0) { TranslateMessage(&message); DispatchMessageW(&message); }
    return 0;
  }
  winrt::init_apartment(winrt::apartment_type::single_threaded);
  WNDCLASSW kind = {};
  kind.lpfnWndProc = DefWindowProcW; kind.hInstance = self; kind.lpszClassName = L"TryPlayer";
  RegisterClassW(&kind);
  HWND window = CreateWindowW(L"TryPlayer", L"Try player", WS_OVERLAPPEDWINDOW, 0, 0, 200, 100, nullptr, nullptr, self, nullptr);
  auto from = winrt::get_activation_factory<SystemMediaTransportControls, ISystemMediaTransportControlsInterop>();
  SystemMediaTransportControls controls{ nullptr };
  winrt::check_hresult(from->GetForWindow(window, winrt::guid_of<SystemMediaTransportControls>(), winrt::put_abi(controls)));
  static int song = 1;
  auto show = [controls] {
    auto words = controls.DisplayUpdater();
    words.Type(MediaPlaybackType::Music);
    words.MusicProperties().Title(winrt::to_hstring(song) + L" 小屋的晚上，一首名字很長的歌");
    words.MusicProperties().Artist(L"Try Player");
    words.Update();
    std::ofstream("player.txt") << song << (controls.PlaybackStatus() == MediaPlaybackStatus::Playing ? " playing" : " paused");
  };
  controls.IsEnabled(true); controls.IsPlayEnabled(true); controls.IsPauseEnabled(true); controls.IsNextEnabled(true); controls.IsPreviousEnabled(true);
  controls.ButtonPressed([controls, show](auto &&, SystemMediaTransportControlsButtonPressedEventArgs const &what) {
    if (what.Button() == SystemMediaTransportControlsButton::Play) controls.PlaybackStatus(MediaPlaybackStatus::Playing);
    if (what.Button() == SystemMediaTransportControlsButton::Pause) controls.PlaybackStatus(MediaPlaybackStatus::Paused);
    if (what.Button() == SystemMediaTransportControlsButton::Next) song++;
    if (what.Button() == SystemMediaTransportControlsButton::Previous) song--;
    show();
  });
  controls.PlaybackStatus(MediaPlaybackStatus::Playing);
  show();
  MSG message;
  while (GetMessageW(&message, nullptr, 0, 0) > 0) { TranslateMessage(&message); DispatchMessageW(&message); }
  return 0;
}
