package test.player;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.media.AudioAttributes;
import android.media.AudioFormat;
import android.media.AudioTrack;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.os.IBinder;
import android.util.Log;

/** Plays silence like a music app plays a song, and logs which buttons reach it. */
public class Player extends Service {
  private MediaSession session;
  private AudioTrack track;

  @Override public IBinder onBind(Intent intent) { return null; }

  @Override public int onStartCommand(Intent intent, int flags, int id) {
    getSystemService(NotificationManager.class).createNotificationChannel(new NotificationChannel("music", "Music", NotificationManager.IMPORTANCE_LOW));
    startForeground(1, new Notification.Builder(this, "music").setSmallIcon(android.R.drawable.ic_media_play).build(), ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
    int second = 44100;
    track = new AudioTrack.Builder()
      .setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build())
      .setAudioFormat(new AudioFormat.Builder().setSampleRate(second).setEncoding(AudioFormat.ENCODING_PCM_16BIT).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build())
      .setTransferMode(AudioTrack.MODE_STATIC).setBufferSizeInBytes(second * 2).build();
    track.write(new short[second], 0, second);
    track.setLoopPoints(0, second, -1);
    session = new MediaSession(this, "Player");
    session.setCallback(new MediaSession.Callback() {
      @Override public void onPlay() { play(true); Log.i("Player", "play"); }
      @Override public void onPause() { play(false); Log.i("Player", "pause"); }
      @Override public void onSkipToNext() { Log.i("Player", "next"); }
    });
    play(true);
    session.setActive(true);
    Log.i("Player", "playing");
    return START_NOT_STICKY;
  }

  private void play(boolean on) {
    if (on) track.play(); else track.pause();
    session.setPlaybackState(new PlaybackState.Builder()
      .setActions(PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PAUSE | PlaybackState.ACTION_SKIP_TO_NEXT)
      .setState(on ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED, 0, 1).build());
  }
}
