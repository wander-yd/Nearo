package app.nearo;

import android.content.Context;
import android.media.AudioManager;
import android.media.AudioPlaybackConfiguration;
import android.os.Handler;
import android.os.Looper;
import android.view.KeyEvent;
import android.webkit.WebView;
import androidx.webkit.JavaScriptReplyProxy;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Pauses and resumes whichever music app was used last, as the buttons on headphones do. That needs no
 * permission, and says nothing about which app or song it is.
 *
 * The page gets window.nearoMusic: it sends "play", "pause", "next", "previous" or "ask", and hears
 * "playing" or "quiet" after "ask" and at every change. Its own sounds count as playing too.
 * "mine music", "mine room", "mine paused" or "mine off" is what the page itself plays (Playing.java); then the page
 * also hears "press play", "press pause", "press next" and "press previous" from the phone's own buttons.
 * "rests [[from, to], ...]" plans when the music pauses by itself (Rests.java).
 */
class Music {
  static final Map<String, Integer> KEYS = Map.of(
    "play", KeyEvent.KEYCODE_MEDIA_PLAY,
    "pause", KeyEvent.KEYCODE_MEDIA_PAUSE,
    "next", KeyEvent.KEYCODE_MEDIA_NEXT,
    "previous", KeyEvent.KEYCODE_MEDIA_PREVIOUS);

  private final AudioManager audio;
  private Context context;
  private final Handler main = new Handler(Looper.getMainLooper());
  private final Runnable tell = this::tell;
  private final AudioManager.AudioPlaybackCallback changes = new AudioManager.AudioPlaybackCallback() {
    @Override public void onPlaybackConfigChanged(List<AudioPlaybackConfiguration> players) {
      // Android's own answer runs a moment behind.
      main.removeCallbacks(tell);
      main.postDelayed(tell, 300);
    }
  };
  private JavaScriptReplyProxy page;
  private String told = "";

  Music(Context context, WebView web, String site) {
    audio = context.getSystemService(AudioManager.class);
    if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return;
    WebViewCompat.addWebMessageListener(web, "nearoMusic", Set.of(site), (view, message, origin, mainFrame, reply) -> {
      if (!mainFrame) return;
      page = reply;
      String wish = String.valueOf(message.getData());
      if (KEYS.containsKey(wish)) { Rests.forget(context); press(audio, wish); }
      else if (wish.startsWith("rests ")) Rests.plan(context, wish.substring(6));
      else if (Set.of("mine music", "mine room", "mine paused", "mine off").contains(wish)) Playing.tell(context, wish.substring(5));
      else if (wish.equals("ask")) { told = ""; tell(); }
    });
    audio.registerAudioPlaybackCallback(changes, main);
    this.context = context;
    Playing.page = button -> { if (page != null) page.postMessage("press " + button); };
  }

  static void press(AudioManager audio, String button) {
    int key = KEYS.get(button);
    audio.dispatchMediaKeyEvent(new KeyEvent(KeyEvent.ACTION_DOWN, key));
    audio.dispatchMediaKeyEvent(new KeyEvent(KeyEvent.ACTION_UP, key));
  }

  private void tell() {
    String now = audio.isMusicActive() ? "playing" : "quiet";
    if (page == null || now.equals(told)) return;
    told = now;
    page.postMessage(now);
  }

  void close() {
    audio.unregisterAudioPlaybackCallback(changes);
    main.removeCallbacks(tell);
    page = null;
    if (context == null) return;
    Playing.page = null;
    Playing.tell(context, "off");
  }
}
