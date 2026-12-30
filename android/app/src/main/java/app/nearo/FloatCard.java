package app.nearo;

import android.annotation.SuppressLint;
import android.content.Context;
import android.content.res.ColorStateList;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.BitmapShader;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Matrix;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.RectF;
import android.graphics.Shader;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.text.Editable;
import android.text.InputFilter;
import android.text.InputType;
import android.text.TextUtils;
import android.text.TextWatcher;
import android.text.format.DateFormat;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowInsets;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InputMethodManager;
import android.widget.EditText;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.SeekBar;
import android.widget.TextView;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Map;
import java.util.function.IntConsumer;

/** The panel that a tap on the room opens at the bottom of the screen. A tap anywhere else closes it. */
@SuppressLint("ViewConstructor")
class FloatCard extends ScrollView {
  static final int PAPER = 0xff302821, BUTTON = 0xff40352b, CHOSEN = 0xffebc28b, TEXT = 0xfff5e8d5, DARK = 0xff251b15, TRACK = 0xff57483a; // as in public/style.css
  private static final int QUIET = 0xffc9b8a7, LINE = 0xff6d5544, EMPTY = 0xff8d7a68; // other text, lines, and a tile without a picture
  private static final int ACROSS = 4, TILE = 84; // tiles in a row, and how high a picture is
  private final List<Runnable> refreshers = new ArrayList<>(), rings = new ArrayList<>(); // rings: those of the tiles that are there now
  private final Runnable outside;
  private final FloatService room;
  private final FloatActs acts;
  private final LinearLayout all, main, looks, form; // looks: the page with size and look; form: where they write one of their own
  private final LinearLayout tiles;
  private final ScrollView shelf;
  private LinearLayout into; // where the next row goes
  private int tab; // of FloatActs.GROUPS
  private String filled = ""; // which tiles are there

  FloatCard(Context context, FloatService room, Runnable outside) {
    super(context);
    this.outside = outside;
    this.room = room;
    acts = new FloatActs(context);
    GradientDrawable paper = shape(PAPER, 0);
    float round = dp(24);
    paper.setCornerRadii(new float[] { round, round, round, round, 0, 0, 0, 0 });
    setBackground(paper);
    all = page(context);
    main = page(context);
    looks = page(context);
    form = page(context);
    looks.setVisibility(GONE);
    form.setVisibility(GONE);
    addView(all);
    all.addView(main);
    all.addView(looks);
    all.addView(form);
    into = main;
    head();

    if (!busy() && doing("custom")) tab = FloatActs.OWN;
    tabs();
    tiles = page(context);
    shelf = new Shelf(context);
    shelf.addView(tiles);
    main.addView(shelf, new LinearLayout.LayoutParams(LayoutParams.MATCH_PARENT, dp(TILE + 46))); // one row, and the edge of the next
    View line = new View(context);
    line.setBackgroundColor(TRACK);
    main.addView(line, new LinearLayout.LayoutParams(LayoutParams.MATCH_PARENT, dp(1)));
    buttons();

    into = looks;
    LinearLayout top = row();
    titled(top, R.string.float_looks);
    turner(top, R.drawable.float_left, R.string.float_left, () -> room.turn(-1));
    turner(top, R.drawable.float_right, R.string.float_right, () -> room.turn(1));

    LinearLayout shapes = row();
    look(shapes, R.drawable.float_look_floor, R.string.float_floor, "floor");
    look(shapes, R.drawable.float_look_cabin, R.string.float_cabin, "cabin");
    look(shapes, R.drawable.float_look_duo, R.string.float_duo, "duo");

    slider(R.drawable.float_size, R.string.float_size, FloatService.SMALLEST, FloatService.LARGEST, room.size, FloatService.USUAL, room::setSize);
    slider(R.drawable.float_opacity, R.string.float_opacity, 20, 100, room.opacity, 100, room::setOpacity);

    LinearLayout switches = row();
    ((LinearLayout.LayoutParams) switches.getLayoutParams()).setMargins(0, dp(10), 0, dp(4));
    circle(switches, R.drawable.float_saver, R.string.float_save, R.string.float_saver, () -> room.saver, () -> room.setSaver(!room.saver));
    circle(switches, R.drawable.float_front, R.string.float_top, R.string.float_always, room::always, () -> room.setAlways(!room.always()));
    circle(switches, R.drawable.float_sky, R.string.float_sky, R.string.float_sky, room::sky, () -> room.setSky(!room.sky()));
    circle(switches, R.drawable.float_through, R.string.float_through, R.string.float_through, () -> false, room::tapThrough); // it closes the card
    into = form;
    writing();
    redraw();
  }

  /** The way back, and what this page is called. */
  private void titled(LinearLayout row, int name) {
    row.setGravity(Gravity.CENTER_VERTICAL);
    round(row, R.drawable.float_back, R.string.float_back, 0, () -> turnTo(main));
    TextView title = text(18, TEXT);
    title.setText(name);
    title.setTypeface(null, Typeface.BOLD);
    title.setPadding(dp(4), 0, 0, 0);
    row.addView(title, new LinearLayout.LayoutParams(0, LayoutParams.WRAP_CONTENT, 1));
  }

  // ---- one of their own, as #own-form on the page
  private EditText words;
  private Tile face;
  private String emoji = FloatActs.WORDS_ONLY;
  private boolean byHand; // a motion was tapped, so the words no longer choose it
  private int keyboard; // how much of the screen it takes

  private void writing() {
    Context context = getContext();
    titled(row(), R.string.group_own);
    LinearLayout line = row();
    line.setGravity(Gravity.CENTER_VERTICAL);
    face = new Tile(context, null, emoji);
    line.addView(face, new LinearLayout.LayoutParams(dp(62), dp(62)));
    words = new EditText(context);
    words.setBackground(shape(BUTTON, dp(14)));
    words.setPadding(dp(14), 0, dp(14), 0);
    words.setTextColor(TEXT);
    words.setTextSize(16);
    words.setHint(R.string.float_words);
    words.setHintTextColor(QUIET);
    words.setSingleLine();
    words.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_CAP_SENTENCES);
    words.setImeOptions(EditorInfo.IME_ACTION_DONE | EditorInfo.IME_FLAG_NO_FULLSCREEN);
    words.setFilters(new InputFilter[] { new InputFilter.LengthFilter(20) }); // as cleanCustom in public/status.js
    GradientDrawable cursor = shape(CHOSEN, 0);
    cursor.setSize(dp(2), 0);
    words.setTextCursorDrawable(cursor);
    words.setHighlightColor(0x66ebc28b);
    words.setOnEditorActionListener((view, action, event) -> { wrote(); return true; });
    words.addTextChangedListener(new TextWatcher() {
      @Override public void beforeTextChanged(CharSequence text, int start, int count, int after) { }
      @Override public void onTextChanged(CharSequence text, int start, int before, int count) { }
      @Override public void afterTextChanged(Editable text) { if (!byHand) pick(acts.emojiFor(text.toString())); }
    });
    LinearLayout.LayoutParams beside = new LinearLayout.LayoutParams(0, dp(52), 1);
    beside.setMargins(dp(3), 0, dp(8), 0);
    line.addView(words, beside);
    round(line, R.drawable.float_use, R.string.float_use, CHOSEN, this::wrote);
    motions = page(context);
    choices = new Shelf(context);
    choices.addView(motions);
    LinearLayout.LayoutParams below = new LinearLayout.LayoutParams(LayoutParams.MATCH_PARENT, dp(TILE + 34 + 56)); // one row, and half of the next
    below.topMargin = dp(8);
    form.addView(choices, below);
  }

  private LinearLayout motions;
  private Shelf choices;
  private final List<Runnable> marks = new ArrayList<>(); // of the motions that are there now

  /** What they can be seen doing while they do it: the picture is them. */
  private void offer() {
    motions.removeAllViews();
    marks.clear();
    LinearLayout row = null;
    int at = 0;
    for (Map.Entry<String, String> motion : FloatActs.MOTIONS.entrySet()) {
      String does = motion.getKey(), one = motion.getValue();
      if (busy() && FloatActs.STOPS.contains(does)) continue;
      if (at++ % ACROSS == 0) { row = new LinearLayout(getContext()); row.setWeightSum(ACROSS); motions.addView(row); }
      LinearLayout line = row;
      Tile picture = new Tile(getContext(), acts.pictureOf(does), one);
      TextView name = cell(row, picture, TILE, FloatActs.name(getContext(), does), () -> { byHand = true; pick(one); });
      marks.add(() -> {
        boolean on = does.equals(acts.does(emoji));
        choose(picture, name, on);
        if (on && !byHand) choices.scrollTo(0, line.getTop());
      });
    }
  }

  private void pick(String next) {
    emoji = next;
    face.show(acts.pictureFor(next), next);
    marks.forEach(Runnable::run);
    redraw();
  }

  private void wrote() {
    FloatActs.One one = acts.write(getContext(), words.getText().toString(), emoji);
    if (one == null) return; // it says nothing yet
    acts.used(one, busy());
    room.link.choose(one);
    filled = "";
    turnTo(main);
    refresh();
  }

  boolean writes() { return form.getVisibility() == VISIBLE; }

  @Override public void onWindowFocusChanged(boolean focused) {
    super.onWindowFocusChanged(focused);
    if (focused && writes()) words.post(() -> getContext().getSystemService(InputMethodManager.class).showSoftInput(words, 0));
  }

  /** The card reaches down behind the keyboard, and what is on it stands above. */
  @Override public WindowInsets onApplyWindowInsets(WindowInsets insets) {
    int now = writes() ? insets.getInsets(WindowInsets.Type.ime()).bottom : 0;
    if (now != keyboard) { keyboard = now; post(room::moveCard); }
    return super.onApplyWindowInsets(insets);
  }

  @Override public boolean dispatchKeyEvent(KeyEvent event) {
    if (event.getKeyCode() != KeyEvent.KEYCODE_BACK || !writes()) return super.dispatchKeyEvent(event);
    if (event.getAction() == KeyEvent.ACTION_UP) { turnTo(main); refresh(); }
    return true;
  }

  /** The other one and what they do, with a wave or a heart for them. During your own focus, below it, until when. */
  private void head() {
    Context context = getContext();
    LinearLayout row = row(), words = page(context), first = new LinearLayout(context);
    row.setGravity(Gravity.CENTER_VERTICAL);
    TextView name = text(18, TEXT), does = text(15, QUIET), mine = text(13, QUIET);
    name.setTypeface(null, Typeface.BOLD);
    does.setPadding(dp(10), 0, 0, 0);
    first.setGravity(Gravity.CENTER_VERTICAL);
    first.addView(name);
    first.addView(does, new LinearLayout.LayoutParams(0, LayoutParams.WRAP_CONTENT, 1));
    words.addView(first);
    words.addView(mine);
    row.addView(words, new LinearLayout.LayoutParams(0, LayoutParams.WRAP_CONTENT, 1));
    View[] greetings = { greeting(row, "👋", R.string.float_wave, "wave"), greeting(row, "❤️", R.string.float_heart, "heart") };
    refreshers.add(() -> {
      FloatLink link = room.link;
      FloatLink.Person me = link.me;
      name.setText(link.mate.name.isEmpty() ? "…" : link.mate.name);
      does.setText(link.mateHere ? told(context, link.mate) : context.getString(R.string.float_gone));
      mine.setVisibility(busy() ? VISIBLE : GONE);
      mine.setText((me.name.isEmpty() ? "" : me.name + "  ") + icon(me) + (me.up > 0 ? "" : "  → " + DateFormat.getTimeFormat(context).format(new Date(me.end))));
      for (View button : greetings) { button.setEnabled(link.mateHere && link.connected); button.setAlpha(button.isEnabled() ? 1 : .4f); }
    });
  }

  private View greeting(LinearLayout row, String icon, int name, String kind) {
    TextView button = text(20, TEXT);
    button.setText(icon);
    button.setGravity(Gravity.CENTER);
    round(row, button, name, BUTTON, () -> room.react(kind));
    ((LinearLayout.LayoutParams) button.getLayoutParams()).leftMargin = dp(8);
    return button;
  }

  private void tabs() {
    LinearLayout row = row();
    ((LinearLayout.LayoutParams) row.getLayoutParams()).setMargins(0, dp(6), 0, dp(6));
    for (int group = 0; group < FloatActs.GROUPS.length; group++) {
      int own = group;
      LinearLayout button = page(getContext());
      TextView name = text(15, QUIET);
      name.setText(FloatActs.GROUPS[group]);
      name.setGravity(Gravity.CENTER);
      View line = new View(getContext());
      button.addView(name, new LinearLayout.LayoutParams(LayoutParams.MATCH_PARENT, dp(43)));
      button.addView(line, new LinearLayout.LayoutParams(LayoutParams.MATCH_PARENT, dp(3)));
      button.setBackground(new RippleDrawable(ColorStateList.valueOf(0x40f5e8d5), null, shape(TEXT, dp(8))));
      button.setContentDescription(name.getText());
      button.setOnClickListener(view -> { tab = own; shelf.scrollTo(0, 0); refresh(); });
      row.addView(button, new LinearLayout.LayoutParams(0, LayoutParams.WRAP_CONTENT, 1));
      refreshers.add(() -> {
        boolean on = tab == own;
        name.setTextColor(on ? TEXT : QUIET);
        name.setTypeface(null, on ? Typeface.BOLD : Typeface.NORMAL);
        line.setBackgroundColor(on ? CHOSEN : TRACK);
        button.setSelected(on);
      });
    }
  }

  /** The tiles of the tab. They stay as they are while the card shows them, so that nothing moves under the finger. */
  private void fill() {
    boolean busy = busy();
    String now = tab + " " + busy;
    if (now.equals(filled)) return;
    filled = now;
    tiles.removeAllViews();
    rings.clear();
    LinearLayout row = null;
    int at = 0;
    if (tab == FloatActs.OWN) {
      at++;
      row = shelfRow();
      cell(row, new Tile(getContext(), null, null), TILE, getContext().getString(R.string.float_new), () -> {
        words.setText("");
        byHand = false;
        offer();
        pick(FloatActs.WORDS_ONLY);
        turnTo(form);
      });
    }
    for (FloatActs.One one : acts.under(tab, busy)) {
      if (at++ % ACROSS == 0) row = shelfRow();
      Tile picture = new Tile(getContext(), acts.picture(one), one.icon());
      TextView name = cell(row, picture, TILE, one.name(getContext()), () -> { acts.used(one, busy()); room.link.choose(one); });
      rings.add(() -> choose(picture, name, doing(one)));
    }
  }

  private LinearLayout shelfRow() {
    LinearLayout row = new LinearLayout(getContext());
    row.setWeightSum(ACROSS); // the last ones are as wide as those above
    tiles.addView(row);
    return row;
  }

  private TextView cell(LinearLayout row, Tile picture, int high, String name, Runnable action) {
    LinearLayout cell = page(getContext());
    cell.addView(picture, new LinearLayout.LayoutParams(LayoutParams.MATCH_PARENT, dp(high + 2 * Tile.AROUND)));
    TextView label = text(13, 0xffe4d6c5);
    label.setText(name);
    label.setGravity(Gravity.CENTER_HORIZONTAL);
    cell.addView(label, new LinearLayout.LayoutParams(LayoutParams.MATCH_PARENT, dp(24)));
    cell.setContentDescription(name);
    cell.setOnClickListener(view -> { action.run(); refresh(); });
    row.addView(cell, new LinearLayout.LayoutParams(0, LayoutParams.WRAP_CONTENT, 1));
    return label;
  }

  private static void choose(Tile picture, TextView name, boolean on) {
    picture.choose(on);
    name.setTextColor(on ? Color.WHITE : 0xffe4d6c5);
    name.setTypeface(null, on ? Typeface.BOLD : Typeface.NORMAL);
    ((View) name.getParent()).setSelected(on);
  }

  private boolean busy() { return state(room.link.me).equals("focus"); }

  private boolean doing(String status) { return state(room.link.me).equals("idle") && room.link.me.status.equals(status); }

  /** Whether they do this now; during a break they do nothing. */
  private boolean doing(FloatActs.One one) {
    FloatLink.Person me = room.link.me;
    if (busy()) return one.same(me.act, me.own == null ? "" : me.own.optString("emoji"), me.own == null ? "" : me.own.optString("words"));
    return doing(one.act()) && one.same(me.status, me.emoji, me.words);
  }

  /** A focus, the music, and the ways out of the card. */
  private void buttons() {
    Context context = getContext();
    LinearLayout row = row();
    row.setGravity(Gravity.CENTER_VERTICAL);
    ((LinearLayout.LayoutParams) row.getLayoutParams()).topMargin = dp(12);
    ImageView focus = round(row, R.drawable.float_begin, R.string.float_begin, CHOSEN, () -> {
      if (busy()) { room.stopFocus(); postDelayed(this::refresh, 8100); }
      else if (room.link.canUndo()) room.undoStop();
      else room.startFocus(acts);
    });
    refreshers.add(() -> {
      boolean undo = room.link.canUndo();
      focus.setImageResource(busy() ? R.drawable.float_stop : undo ? R.drawable.float_undo : R.drawable.float_begin);
      focus.setContentDescription(context.getString(busy() ? R.string.float_stop : undo ? R.string.float_undo : R.string.float_begin));
    });

    LinearLayout music = new LinearLayout(context);
    GradientDrawable edge = shape(0, dp(25));
    edge.setStroke(dp(1), LINE);
    music.setBackground(edge);
    music.setPadding(dp(1), dp(1), dp(1), dp(1));
    LinearLayout.LayoutParams beside = new LinearLayout.LayoutParams(LayoutParams.WRAP_CONTENT, LayoutParams.WRAP_CONTENT);
    beside.leftMargin = dp(8);
    row.addView(music, beside);
    round(music, R.drawable.float_previous, R.string.float_previous, 0, () -> room.music("previous"));
    ImageView play = round(music, R.drawable.float_play, R.string.float_play, 0, () -> room.music(room.playing() ? "pause" : "play"));
    round(music, R.drawable.float_next, R.string.float_next, 0, () -> room.music("next"));
    refreshers.add(() -> {
      play.setImageResource(room.playing() ? R.drawable.float_pause : R.drawable.float_play);
      play.setContentDescription(context.getString(room.playing() ? R.string.float_pause : R.string.float_play));
    });

    row.addView(new View(context), new LinearLayout.LayoutParams(0, 1, 1));
    round(row, R.drawable.float_cabin, R.string.float_open, 0, room::openNearo);
    round(row, R.drawable.float_set, R.string.float_looks, 0, () -> turnTo(looks));
    round(row, R.drawable.float_down, R.string.float_put, 0, room::putAway);
  }

  private ImageView round(LinearLayout row, int icon, int name, int color, Runnable action) {
    ImageView button = new ImageView(getContext());
    button.setImageResource(icon);
    button.setColorFilter(color == CHOSEN ? DARK : TEXT);
    button.setScaleType(ImageView.ScaleType.CENTER);
    round(row, button, name, color, action);
    return button;
  }

  private void round(LinearLayout row, View button, int name, int color, Runnable action) {
    button.setBackground(new RippleDrawable(ColorStateList.valueOf(color == CHOSEN ? 0x40251b15 : 0x40f5e8d5), shape(color, dp(24)), shape(TEXT, dp(24))));
    button.setContentDescription(getContext().getString(name));
    button.setOnClickListener(view -> { action.run(); refresh(); });
    row.addView(button, new LinearLayout.LayoutParams(dp(48), dp(48)));
  }

  private TextView text(int size, int color) {
    TextView text = new TextView(getContext());
    text.setTextSize(size);
    text.setTextColor(color);
    text.setSingleLine();
    text.setEllipsize(TextUtils.TruncateAt.END);
    return text;
  }

  /** The picture of one thing to do, a big icon where there is none, or a + (no icon). A gold ring when it is chosen. */
  private class Tile extends View {
    static final int AROUND = 5; // for the ring
    private Bitmap picture;
    private String icon;
    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final RectF box = new RectF();
    private final Path corners = new Path();
    private boolean chosen, whole; // whole: all of the picture, on the colour of a button

    Tile(Context context, Bitmap picture, String icon) {
      super(context);
      this.picture = picture;
      this.icon = icon;
      paint.setTextAlign(Paint.Align.CENTER);
      paint.setTextSize(dp(30));
    }

    void show(Bitmap picture, String icon) { this.picture = picture; this.icon = icon; invalidate(); }

    void choose(boolean on) { if (chosen != on) { chosen = on; invalidate(); } }

    @Override protected void onSizeChanged(int width, int height, int before, int then) {
      box.set(dp(AROUND), dp(AROUND), width - dp(AROUND), height - dp(AROUND));
      corners.reset();
      corners.addRoundRect(box, dp(16), dp(16), Path.Direction.CW);
    }

    private void ring(Canvas canvas, float outside, float wide, float corner) {
      paint.setStyle(Paint.Style.STROKE);
      paint.setStrokeWidth(wide);
      paint.setColor(CHOSEN);
      canvas.drawRoundRect(box.left - outside, box.top - outside, box.right + outside, box.bottom + outside, corner, corner, paint);
      paint.setStyle(Paint.Style.FILL);
    }

    @Override protected void onDraw(Canvas canvas) {
      float middle = box.centerY() - (paint.ascent() + paint.descent()) / 2;
      if (icon == null) {
        ring(canvas, -dp(1), dp(2), dp(15));
        canvas.drawText("+", box.centerX(), middle, paint);
        return;
      }
      paint.setColor(whole ? BUTTON : EMPTY);
      canvas.drawPath(corners, paint);
      if (whole) {
        float scale = Math.min(box.width() * .92f / picture.getWidth(), box.height() * .9f / picture.getHeight());
        float wide = picture.getWidth() * scale / 2, high = picture.getHeight() * scale / 2;
        paint.setFilterBitmap(true);
        canvas.drawBitmap(picture, null, new RectF(box.centerX() - wide, box.centerY() - high, box.centerX() + wide, box.centerY() + high), paint);
      } else if (picture == null) { paint.setColor(TEXT); canvas.drawText(icon, box.centerX(), middle, paint); }
      else {
        // Whole pixels stay sharp and the edge stays smooth: the picture is the colour of the rounded shape.
        BitmapShader pixels = new BitmapShader(picture, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP);
        float scale = Math.max(box.width(), box.height()) / picture.getWidth();
        Matrix place = new Matrix();
        place.setScale(scale, scale);
        place.postTranslate(box.centerX() - picture.getWidth() * scale / 2, box.top);
        pixels.setLocalMatrix(place);
        paint.setShader(pixels);
        paint.setFilterBitmap(false);
        canvas.drawPath(corners, paint);
        paint.setShader(null);
      }
      if (chosen) ring(canvas, dp(3.5f), dp(3), dp(19.5f));
    }
  }

  /** Scrolls by itself, also inside a card that has to scroll on a phone held sideways. */
  private static class Shelf extends ScrollView {
    Shelf(Context context) { super(context); setVerticalScrollBarEnabled(false); }

    @Override public boolean dispatchTouchEvent(MotionEvent event) {
      if (event.getActionMasked() == MotionEvent.ACTION_DOWN && (canScrollVertically(1) || canScrollVertically(-1))) getParent().requestDisallowInterceptTouchEvent(true);
      return super.dispatchTouchEvent(event);
    }
  }

  private LinearLayout page(Context context) {
    LinearLayout page = new LinearLayout(context);
    page.setOrientation(LinearLayout.VERTICAL);
    return page;
  }

  private void turnTo(LinearLayout page) {
    if (writes() && page != form) getContext().getSystemService(InputMethodManager.class).hideSoftInputFromWindow(getWindowToken(), 0);
    for (LinearLayout one : new LinearLayout[] { main, looks, form }) one.setVisibility(one == page ? VISIBLE : GONE);
    if (page == form) words.requestFocus(); // the window can have the keyboard now: see cardPlace in FloatService.java
    else keyboard = 0;
  }

  /** Room for the phone's own buttons below the card's, or for the keyboard. */
  void standOn(int below) { all.setPadding(dp(16), dp(12), dp(16), dp(12) + Math.max(below, keyboard)); }

  /** The other one's name and what they do. */
  static String describe(Context context, FloatLink link) {
    if (link.mateHere) return link.mate.name + "  " + icon(link.mate);
    return link.mate.name.isEmpty() ? "…" : link.mate.name + "  " + context.getString(R.string.float_gone);
  }

  private static String state(FloatLink.Person who) { return who.state(System.currentTimeMillis()); }

  static boolean justHere(FloatLink.Person who) { return state(who).equals("idle") && who.status.equals("here"); }

  /** The icon alone, for the bubble over their head. */
  static String emoji(FloatLink.Person who) {
    switch (state(who)) {
      case "focus":
        if (who.away) return "📱";
        return who.act.equals("custom") && who.own != null ? any(who.own.optString("emoji")) : FloatActs.icon(who.act, "📖");
      case "break": return "☕";
      default: return who.status.equals("custom") ? any(who.emoji) : FloatActs.icon(who.status, "🙂");
    }
  }

  private static String any(String emoji) { return emoji.isEmpty() ? "💬" : emoji; }

  /** With the words of their own. */
  private static String icon(FloatLink.Person who) {
    boolean focus = state(who).equals("focus");
    if (focus && !who.away && who.act.equals("custom") && who.own != null) return (who.own.optString("emoji") + " " + who.own.optString("words")).trim();
    if (state(who).equals("idle") && who.status.equals("custom")) return (who.emoji + " " + who.words).trim();
    return emoji(who);
  }

  /** The same with the name of it, where it has one. */
  private static String told(Context context, FloatLink.Person who) {
    boolean focus = state(who).equals("focus");
    String doing = focus ? who.away ? "phone" : who.act : state(who).equals("idle") ? who.status : "";
    return (icon(who) + "  " + FloatActs.name(context, doing)).trim();
  }

  private interface Check { boolean on(); }

  private void look(LinearLayout row, int image, int name, String value) {
    Tile picture = new Tile(getContext(), BitmapFactory.decodeResource(getResources(), image), "");
    picture.whole = true;
    TextView label = cell(row, picture, 78, getContext().getString(name), () -> room.setLook(value));
    refreshers.add(() -> choose(picture, label, room.look.equals(value)));
  }

  /** A round button with its name below, gold while it is on. said: its whole name, for a screen reader. */
  private void circle(LinearLayout row, int icon, int name, int said, Check check, Runnable action) {
    LinearLayout cell = page(getContext());
    cell.setGravity(Gravity.CENTER_HORIZONTAL);
    ImageView button = new ImageView(getContext());
    button.setImageResource(icon);
    button.setScaleType(ImageView.ScaleType.CENTER);
    GradientDrawable disc = shape(BUTTON, dp(26));
    RippleDrawable paper = new RippleDrawable(ColorStateList.valueOf(0x40f5e8d5), disc, null);
    button.setBackground(paper);
    cell.addView(button, new LinearLayout.LayoutParams(dp(52), dp(52)));
    TextView label = text(13, QUIET);
    label.setText(name);
    label.setPadding(0, dp(6), 0, 0);
    label.setGravity(Gravity.CENTER);
    cell.addView(label);
    cell.setContentDescription(getContext().getString(said));
    cell.setOnClickListener(view -> { action.run(); refresh(); });
    row.addView(cell, new LinearLayout.LayoutParams(0, LayoutParams.WRAP_CONTENT, 1));
    refreshers.add(() -> {
      boolean on = check.on();
      disc.setColor(on ? CHOSEN : BUTTON);
      paper.setColor(ColorStateList.valueOf(on ? 0x40251b15 : 0x40f5e8d5));
      button.setColorFilter(on ? DARK : TEXT);
      label.setTextColor(on ? TEXT : QUIET);
      cell.setSelected(on);
    });
  }

  /** Turns one step on a tap and keeps turning while held. */
  @SuppressLint("ClickableViewAccessibility")
  private void turner(LinearLayout row, int icon, int name, Runnable step) {
    ImageView button = round(row, icon, name, 0, step);
    Runnable again = new Runnable() {
      @Override public void run() { step.run(); button.postDelayed(this, 90); }
    };
    button.setOnTouchListener((view, event) -> {
      if (event.getActionMasked() == MotionEvent.ACTION_DOWN) button.postDelayed(again, 350);
      if (event.getActionMasked() == MotionEvent.ACTION_UP || event.getActionMasked() == MotionEvent.ACTION_CANCEL) button.removeCallbacks(again);
      return false;
    });
  }

  /** whole: what counts as 100%. */
  private void slider(int icon, int name, int min, int max, int value, int whole, IntConsumer change) {
    LinearLayout row = row();
    row.setGravity(Gravity.CENTER_VERTICAL);
    ImageView label = new ImageView(getContext());
    label.setImageResource(icon);
    label.setColorFilter(TEXT);
    LinearLayout.LayoutParams first = new LinearLayout.LayoutParams(dp(24), dp(24));
    first.leftMargin = dp(6);
    row.addView(label, first);
    TextView part = text(14, QUIET);
    part.setGravity(Gravity.END);
    part.setText(value * 100 / whole + "%");
    SeekBar bar = new SeekBar(getContext());
    bar.setMin(min);
    bar.setMax(max);
    bar.setProgress(value);
    bar.setProgressTintList(ColorStateList.valueOf(CHOSEN));
    bar.setThumbTintList(ColorStateList.valueOf(0xfffff3dc));
    bar.setProgressBackgroundTintList(ColorStateList.valueOf(TRACK));
    bar.setContentDescription(getContext().getString(name));
    bar.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener() {
      @Override public void onProgressChanged(SeekBar bar, int value, boolean byHand) { part.setText(value * 100 / whole + "%"); if (byHand) change.accept(value); }
      @Override public void onStartTrackingTouch(SeekBar bar) { }
      @Override public void onStopTrackingTouch(SeekBar bar) { }
    });
    row.addView(bar, new LinearLayout.LayoutParams(0, dp(46), 1));
    row.addView(part, new LinearLayout.LayoutParams(dp(44), LayoutParams.WRAP_CONTENT));
  }

  private void redraw() {
    fill();
    for (Runnable refresher : refreshers) refresher.run();
    for (Runnable ring : rings) ring.run();
  }

  void refresh() {
    redraw();
    room.moveCard();
  }

  private LinearLayout row() {
    LinearLayout row = new LinearLayout(getContext());
    into.addView(row, new LinearLayout.LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT));
    return row;
  }

  static GradientDrawable shape(int color, float corner) {
    GradientDrawable shape = new GradientDrawable();
    shape.setColor(color);
    shape.setCornerRadius(corner);
    return shape;
  }
  private int dp(float value) { return Math.round(value * getResources().getDisplayMetrics().density); }

  @SuppressLint("ClickableViewAccessibility")
  @Override public boolean onTouchEvent(MotionEvent event) {
    if (event.getActionMasked() == MotionEvent.ACTION_OUTSIDE) { outside.run(); return true; }
    super.onTouchEvent(event); // on a phone held sideways it scrolls
    return true;
  }
}
