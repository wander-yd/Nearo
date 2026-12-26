// Everything the program writes, in the language chosen in Nearo. The code is written in Traditional Chinese,
// and T() gives the same in the other two; test/desk.test.js finds what is missing here.
// Until Nearo has been open on this computer it follows Windows.
#pragma once

struct Word { const wchar_t *hant, *hans, *en; };
static const Word words[] = {
  // what people do
  { L"在這裡", L"在这里", L"Here" }, { L"走走", L"走走", L"Walk" }, { L"休息", L"休息", L"Rest" }, { L"小睡", L"小睡", L"Nap" }, { L"吃東西", L"吃东西", L"Eat" }, { L"喝東西", L"喝东西", L"Drink" },
  { L"煮飯", L"煮饭", L"Cook" }, { L"去睡覺", L"去睡觉", L"Bed" }, { L"出門", L"出门", L"Out" }, { L"寫字", L"写字", L"Write" }, { L"用電腦", L"用电脑", L"Laptop" }, { L"寫程式", L"写程序", L"Code" },
  { L"看書", L"看书", L"Read" }, { L"畫畫", L"画画", L"Paint" }, { L"織毛線", L"织毛线", L"Knit" }, { L"打掃", L"打扫", L"Clean" }, { L"澆花", L"浇花", L"Water" }, { L"打遊戲", L"打游戏", L"Game" },
  { L"聽音樂", L"听音乐", L"Listen" }, { L"彈吉他", L"弹吉他", L"Guitar" }, { L"健身", L"健身", L"Gym" }, { L"瑜伽", L"瑜伽", L"Yoga" }, { L"泡澡", L"泡澡", L"Bath" }, { L"玩手機", L"玩手机", L"Phone" },
  // what they said when they left
  { L"說要走走", L"说要走走", L"said: walking" }, { L"說要去休息", L"说要去休息", L"said: resting" }, { L"說要小睡", L"说要小睡", L"said: a nap" }, { L"說要去吃東西", L"说要去吃东西", L"said: eating" },
  { L"說要喝東西", L"说要喝东西", L"said: drinking" }, { L"說要去煮飯", L"说要去煮饭", L"said: cooking" }, { L"說要去睡覺", L"说要去睡觉", L"said: off to bed" }, { L"說要出門", L"说要出门", L"said: heading out" },
  { L"說要寫字", L"说要写字", L"said: writing" }, { L"說要用電腦", L"说要用电脑", L"said: on the laptop" }, { L"說要寫程式", L"说要写程序", L"said: coding" }, { L"說要看書", L"说要看书", L"said: reading" },
  { L"說要畫畫", L"说要画画", L"said: painting" }, { L"說要織毛線", L"说要织毛线", L"said: knitting" }, { L"說要打掃", L"说要打扫", L"said: cleaning" }, { L"說要澆花", L"说要浇花", L"said: watering" },
  { L"說要打遊戲", L"说要打游戏", L"said: gaming" }, { L"說要聽音樂", L"说要听音乐", L"said: music" }, { L"說要彈吉他", L"说要弹吉他", L"said: guitar" }, { L"說要去健身", L"说要去健身", L"said: working out" },
  { L"說要做瑜伽", L"说要做瑜伽", L"said: yoga" }, { L"說要泡澡", L"说要泡澡", L"said: bath" }, { L"說要玩手機", L"说要玩手机", L"said: on the phone" }, { L"說「{}」", L"说「{}」", L"said \"{}\"" },
  // over the room
  { L"離開了頁面", L"离开了页面", L"Stepped away" }, { L"專注中", L"专注中", L"Focusing" }, { L"休息中", L"休息中", L"On a break" }, { L"對方", L"对方", L"Friend" },
  { L"還沒有登入", L"还没有登录", L"Not signed in" }, { L"在另一台電腦開著", L"在另一台电脑开着", L"Open on another computer" }, { L"連線中…", L"连接中…", L"Connecting…" },
  { L"往上數", L"往上数", L"Count up" }, { L"{} 分鐘", L"{} 分钟", L"{} min" }, { L"用 8 位登入碼登入", L"用 8 位登录码登录", L"Sign in with a code" },
  { L"對方專注結束後會看到", L"对方专注结束后会看到", L"They'll see it after their focus" }, { L"你揮了揮手 👋", L"你挥了挥手 👋", L"You waved 👋" }, { L"你送了愛心 ❤️", L"你送了爱心 ❤️", L"You sent a heart ❤️" },
  { L"專注結束，休息 {} 分鐘 ☕", L"专注结束，休息 {} 分钟 ☕", L"Focus done, {} min break ☕" }, { L"{} 向你揮手 👋", L"{} 向你挥手 👋", L"{} waves at you 👋" }, { L"{} 送你愛心 ❤️", L"{} 送你爱心 ❤️", L"{} sends you a heart ❤️" },
  { L"{} 來了", L"{} 来了", L"{} is here" }, { L"這首歌現在播不了", L"这首歌现在播不了", L"This song can't play right now" }, { L"在這裡 👋", L"在这里 👋", L"Here 👋" }, { L"按住 Ctrl 就點得到小屋", L"按住 Ctrl 就点得到小屋", L"Hold Ctrl to click the room" },
  { L"在「開始」也找得到 Nearo 了 ✨", L"在「开始」也找得到 Nearo 了 ✨", L"Nearo is in the Start menu now ✨" }, { L"已更新到新版 ✨", L"已更新到新版 ✨", L"Updated ✨" },
  // the panel
  { L"在做什麼", L"在做什么", L"What are you doing?" },
  { L"常用", L"常用", L"Recent" }, { L"做事", L"做事", L"Tasks" }, { L"生活", L"生活", L"Daily" }, { L"活動", L"活动", L"Fun" }, { L"我的", L"我的", L"Mine" }, { L"新的", L"新的", L"New" }, { L"不在", L"不在", L"Away" }, { L"設定", L"设置", L"Settings" },
  { L"沒有牆", L"没有墙", L"No walls" }, { L"整間", L"整间", L"Cabin" }, { L"兩個人", L"两个人", L"Just us" }, { L"低", L"低", L"Low" }, { L"中", L"中", L"Mid" }, { L"高", L"高", L"High" },
  { L"音樂", L"音乐", L"Music" }, { L"省電", L"省电", L"Saver" }, { L"固定", L"固定", L"Lock" }, { L"穿過", L"穿过", L"Through" }, { L"天氣", L"天气", L"Weather" }, { L"打開 Nearo", L"打开 Nearo", L"Open Nearo" }, { L"更多", L"更多", L"More" },
  { L"一直在最上面", L"一直在最上面", L"Always on top" }, { L"全螢幕時藏起來", L"全屏时藏起来", L"Hide in full screen" }, { L"開機時打開", L"开机时打开", L"Open with Windows" }, { L"休息時音樂停", L"休息时音乐停", L"Pause music on breaks" },
  { L"專注中小停頓", L"专注中小停顿", L"Short pauses in focus" }, { L"每 {} 分鐘", L"每 {} 分钟", L"Every {} min" }, { L"回到右下角", L"回到右下角", L"Back to the corner" }, { L"用量", L"用量", L"Usage" },
  { L"登入", L"登录", L"Sign in" }, { L"登出", L"退出登录", L"Sign out" }, { L"關閉", L"关闭", L"Quit" },
  // signing in
  { L"登入 Nearo", L"登录 Nearo", L"Sign in to Nearo" }, { L"在 Nearo 按：設定 › 登入方式 › 連接其他裝置\n把那裡的 8 位登入碼打在這裡。", L"在 Nearo 按：设置 › 登录方式 › 连接其他设备\n把那里的 8 位登录码打在这里。", L"Settings › Ways to sign in › Link another device.\nNearo shows 8 digits there. Type them here." },
  { L"連接", L"连接", L"Connect" }, { L"登入碼是 8 個數字。", L"登录码是 8 个数字。", L"The code has 8 digits." }, { L"正在連接…", L"正在连接…", L"Connecting…" }, { L"登入碼不正確或已過期。", L"登录码不正确或已过期。", L"This code is wrong or has expired." },
  { L"這是配對碼，不是登入碼。", L"这是配对码，不是登录码。", L"This is a pairing code, not a sign-in code." }, { L"試太多次了，請 10 分鐘後再試。", L"试太多次了，请 10 分钟后再试。", L"Too many tries. Try again in 10 minutes." }, { L"暫時連不上 Nearo，請再試一次。", L"暂时连不上 Nearo，请再试一次。", L"Can't reach Nearo right now. Try again." },
  { L"要在這台電腦登出 Nearo 嗎？", L"要在这台电脑退出登录 Nearo 吗？", L"Sign out of Nearo on this computer?" }, { L"要從這台電腦移除 Nearo 嗎？", L"要从这台电脑移除 Nearo 吗？", L"Remove Nearo from this computer?" },
  // usage, and what can go wrong
  { L"Nearo 用量 · 第 {} 版", L"Nearo 用量 · 第 {} 版", L"Nearo usage · version {}" }, { L"即時 3D", L"实时 3D", L"live 3D" },
  { L"模式：%s\n記憶體：%.0f MB\n處理器：平均 %.1f%%（過去 %.0f 分鐘）\n\n換模式後等幾分鐘再看，會比較準。", L"模式：%s\n内存：%.0f MB\n处理器：平均 %.1f%%（过去 %.0f 分钟）\n\n换模式后等几分钟再看，会比较准。", L"Mode: %s\nMemory: %.0f MB\nProcessor: %.1f%% on average (last %.0f min)\n\nAfter changing the mode, wait a few minutes for a fair number." },
  { L"模式：%s\n記憶體：%.0f MB\n\n剛開始，請等一分鐘再看處理器用量。", L"模式：%s\n内存：%.0f MB\n\n刚开始，请等一分钟再看处理器用量。", L"Mode: %s\nMemory: %.0f MB\n\nJust started. Look again in a minute for the processor." },
  { L"打不開小屋的畫面。", L"打不开小屋的画面。", L"The room can't be opened." }, { L"這台電腦不能顯示沒有框的畫面。", L"这台电脑不能显示没有框的画面。", L"This computer can't show a window without a frame." },
  { L"打不開 Windows 內建的網頁引擎（WebView2）。", L"打不开 Windows 内置的网页引擎（WebView2）。", L"Windows' built-in web engine (WebView2) doesn't open." }, { L"找不到 Windows 內建的網頁引擎（WebView2）。", L"找不到 Windows 内置的网页引擎（WebView2）。", L"Windows' built-in web engine (WebView2) is missing." },
};

enum Tongue { HANT, HANS, EN };
static Tongue tongue = HANT;
static const wchar_t *T(const wchar_t *hant) {
  if (tongue != HANT) for (auto &one : words) if (!wcscmp(one.hant, hant)) return tongue == EN ? one.en : one.hans;
  return hant;
}
static wstring fill(wstring text, const wstring &with) { // puts it where the {} is
  size_t at = text.find(L"{}");
  return at == wstring::npos ? text : text.replace(at, 2, with);
}
// code: as in public/strings.js. Returns whether it is another one than before.
static bool speak(const wstring &code) {
  Tongue next = code == L"en" ? EN : code == L"zh" ? HANS : code == L"hant" ? HANT : tongue;
  bool changed = next != tongue;
  tongue = next;
  return changed;
}
static void readTongue() {
  LANGID windows = GetUserDefaultUILanguage();
  WORD kind = SUBLANGID(windows);
  bool simplified = kind == SUBLANG_CHINESE_SIMPLIFIED || kind == SUBLANG_CHINESE_SINGAPORE;
  speak(PRIMARYLANGID(windows) != LANG_CHINESE ? L"en" : simplified ? L"zh" : L"hant");
  speak(readText(L"language", L""));
}
