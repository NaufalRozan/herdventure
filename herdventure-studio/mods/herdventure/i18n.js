// The words the Herdventure shows, in English (the default) or Indonesian. The island's EN / ID
// button switches every copy of the mod at once (shared "herdventure.lang", kept in localStorage).

import { shared, setShared } from "herdr";

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

const WORDS = {
  en: {
    // What a hero is doing, by class.
    "verb.rin": "Slashing", "verb.kael": "Casting", "verb.momo": "Praying", "verb.bram": "Forging",
    "verb.yuki": "Shooting", "verb.zed": "Sneaking", "verb.lumi": "Brewing", "verb.taro": "Guarding",
    "verb.any": "Working",
    "status.blocked": "Waiting for you", "status.done": "Done", "status.idle": "Resting",
    // How long: "just now", 5m, 2h 10m, 1d 3h.
    "time.now": "just now", "time.h": "h", "time.d": "d",
    "since.working": (d, fresh) => (fresh ? "Working, just started" : `Working for ${d}`),
    "since.blocked": (d, fresh) => (fresh ? "Waiting since just now" : `Waiting for ${d}`),
    "since.short": (d, fresh) => (fresh ? "now" : `${d} ago`),
    "since.long": (d, fresh) => (fresh ? "Last worked just now" : `Last worked ${d} ago`),
    // The island.
    "heroes": (n) => plural(n, "hero", "heroes"),
    "helpers": (n) => plural(n, "helper", "helpers"),
    "noAgents": "No agents yet.",
    "hero.tip": (name, hero, cls, asking) => `${name} · ${hero} (${cls})\nClick: ${asking ? "answer" : "open"} · right-click: change character`,
    "more.tip": (n) => `${plural(n, "more helper", "more helpers")} (see the Guild)`,
    "minion.tip": "Slime King's minion · gone when a test or build passes",
    "victory.sub": (lv) => `Slime King Lv ${lv} defeated`,
    "gold": (n) => `+${n} gold`,
    "gold.tip": "Guild gold: passing tests and builds, commits, pushes",
    "place.guild": "Guild Hall · shop: dyes and titles", "place.forge": "Forge · potions and bombs", "place.board": "Quest board · Hall of Fame",
    "shop.preview": "Preview", "shop.buyWear": "Buy & wear", "shop.wear": "Wear", "shop.undo": "Undo", "shop.tryTip": "Click to try it on in the preview",
    "shop.name": "Guild Shop", "shop.buy": "Buy", "shop.use": "Use", "shop.owned": "Owned", "shop.none": "None",
    "shop.tab.looks": "Looks", "shop.tab.battle": "Battle", "shop.tab.guild": "Guild",
    "shop.dyes": "Name dyes · 300 each, for every hero", "shop.titles": "Titles · 500 each, shown over the name",
    "shop.dress": "Dress a hero", "shop.dye": "Dye", "shop.title": "Title", "shop.buyFirst": "Buy one on the left first.",
    "shop.inBag": (n) => `In bag: ${n}`, "shop.cant": "Not enough gold.",
    "shop.earn": "Gold comes from passing tests and builds, commits and pushes.",
    "shop.battleNote": "Use works on every open island. Items wait in the bag until you use them.",
    "gold.tipShop": "Guild gold (passing tests and builds, commits, pushes) · click: shop",
    "dye.gold": "Gold", "dye.ruby": "Ruby", "dye.jade": "Jade", "dye.violet": "Violet", "dye.sky": "Sky",
    "title.bugSlayer": "Bug Slayer", "title.mergeMaster": "Merge Master", "title.nightOwl": "Night Owl",
    "title.testKnight": "Test Knight", "title.refactorSage": "Refactor Sage", "title.deployRanger": "Deploy Ranger",
    "item.potion": "Critical potion", "item.potion.about": "The next blow on the boss hits for 3×.",
    "item.bomb": "Slime bomb", "item.bomb.about": "Every minion on the island bursts at once.",
    "item.potion.on": "⚗ Critical potion: the next blow hits 3×", "item.bomb.on": (n) => `✸ Slime bomb: ${n} minions burst`,
    "item.fame": "Hall of Fame", "item.fame.about": "Records in the Guild list: highest boss slain, kills, top hero.",
    "fame.title": "Hall of Fame", "fame.best": "Highest boss slain", "fame.kills": "Bosses slain", "fame.top": "Top damage",
    "fame.locked": "Buy the Hall of Fame to show this in the Guild list. Records are kept either way.",
    "cam.out": "Zoom out (scroll)", "cam.in": "Zoom in (scroll)", "cam.fit": "Whole island", "cam.find": "To the active hero",
    "perf.high": "Quality: high", "perf.balanced": "Quality: balanced", "perf.eco": "Quality: eco",
    "perf.tip": (next) => `High slides everything smoothly but keeps the window redrawing; balanced steps at 5 frames a second; eco uses the least CPU · click: ${next.replace("Quality: ", "")}`,
    "lang.tip": "Language: English · click for Bahasa Indonesia",
    "ev.pass": (what, n) => `${what} passed — critical strike!${n ? ` ${plural(n, "minion", "minions")} gone` : ""}`,
    "ev.fail": (what) => `${what} failed — the Slime King calls a minion`,
    "ev.commit": "commit — treasure!",
    "ev.push": "push — fireworks!",
    // The Guild list.
    "guild.peek": "Click: peek at the terminal",
    "guild.open": "Click: open · right-click: change character",
    "helper.task": "Running a command", "helper.agent": "Helping", "helper.live": "Active",
    "helper.bg": "background",
    "talk": "Talk",
    // The dialogue window.
    "dlg.asks": (name) => `${name} asks`,
    "dlg.reply": "Write a reply…",
    "dlg.esc": "Esc · Decline", "dlg.enter": "Enter · Choose", "dlg.go": "Open terminal", "close": "Close",
    // The helper window.
    "watch.output": "Output", "watch.command": "Command", "watch.procs": "Processes",
    "watch.nocmd": "(command not recorded)",
    "watch.head": ["PID", "TIME", "CPU", "RAM", "COMMAND"],
    "watch.ended": "The task has finished: no processes are running.",
    "watch.done": "Done", "watch.running": "Running", "watch.working": "Working",
    "watch.noout": "Nothing printed yet.", "watch.nosteps": "No steps yet.",
    "watch.agent": "Open agent terminal",
    "ago.s": "s", "ago.m": "m", "ago.h": "h",
  },
  id: {
    "verb.rin": "Menebas", "verb.kael": "Merapal", "verb.momo": "Berdoa", "verb.bram": "Menempa",
    "verb.yuki": "Memanah", "verb.zed": "Menyelinap", "verb.lumi": "Meracik", "verb.taro": "Bertahan",
    "verb.any": "Bekerja",
    "status.blocked": "Menunggu jawaban", "status.done": "Selesai", "status.idle": "Santai",
    "time.now": "baru saja", "time.h": "j", "time.d": "h",
    "since.working": (d, fresh) => (fresh ? "Kerja baru mulai" : `Kerja sejak ${d}`),
    "since.blocked": (d, fresh) => (fresh ? "Menunggu baru saja" : `Menunggu ${d}`),
    "since.short": (d, fresh) => (fresh ? "baru" : `${d} lalu`),
    "since.long": (d, fresh) => (fresh ? "Kerja terakhir baru saja" : `Kerja terakhir ${d} lalu`),
    "heroes": (n) => `${n} hero`,
    "helpers": (n) => `${n} pembantu`,
    "noAgents": "Belum ada agent.",
    "hero.tip": (name, hero, cls, asking) => `${name} · ${hero} (${cls})\nKlik: ${asking ? "jawab" : "buka"} · klik kanan: ganti karakter`,
    "more.tip": (n) => `${n} pembantu lagi (lihat di Guild)`,
    "minion.tip": "Anak buah Slime King · lenyap saat test/build lulus",
    "victory.sub": (lv) => `Slime King Lv ${lv} kalah`,
    "gold": (n) => `+${n} emas`,
    "gold.tip": "Emas guild: test/build lulus, commit, push",
    "place.guild": "Balai Guild · toko: warna dan gelar", "place.forge": "Pandai besi · ramuan dan bom", "place.board": "Papan quest · Hall of Fame",
    "shop.preview": "Pratinjau", "shop.buyWear": "Beli & pakai", "shop.wear": "Pakai", "shop.undo": "Batal", "shop.tryTip": "Klik untuk dicoba di pratinjau",
    "shop.name": "Toko Guild", "shop.buy": "Beli", "shop.use": "Pakai", "shop.owned": "Dimiliki", "shop.none": "Tanpa",
    "shop.tab.looks": "Penampilan", "shop.tab.battle": "Tempur", "shop.tab.guild": "Guild",
    "shop.dyes": "Warna nama · 300, untuk semua hero", "shop.titles": "Gelar · 500, tampil di atas nama",
    "shop.dress": "Dandani hero", "shop.dye": "Warna", "shop.title": "Gelar", "shop.buyFirst": "Beli dulu di kiri.",
    "shop.inBag": (n) => `Di tas: ${n}`, "shop.cant": "Emas tidak cukup.",
    "shop.earn": "Emas didapat dari test/build lulus, commit, dan push.",
    "shop.battleNote": "Pakai berlaku di semua pulau yang terbuka. Item tetap di tas sampai dipakai.",
    "gold.tipShop": "Emas guild (test/build lulus, commit, push) · klik: toko",
    "dye.gold": "Emas", "dye.ruby": "Rubi", "dye.jade": "Giok", "dye.violet": "Ungu", "dye.sky": "Langit",
    "title.bugSlayer": "Pembasmi Bug", "title.mergeMaster": "Raja Merge", "title.nightOwl": "Burung Hantu",
    "title.testKnight": "Ksatria Test", "title.refactorSage": "Pertapa Refactor", "title.deployRanger": "Penjaga Deploy",
    "item.potion": "Ramuan kritis", "item.potion.about": "Pukulan berikutnya ke bos 3× lipat.",
    "item.bomb": "Bom slime", "item.bomb.about": "Semua minion di pulau langsung pecah.",
    "item.potion.on": "⚗ Ramuan kritis: pukulan berikutnya 3×", "item.bomb.on": (n) => `✸ Bom slime: ${n} minion pecah`,
    "item.fame": "Hall of Fame", "item.fame.about": "Rekor di daftar Guild: bos tertinggi, jumlah kalah, hero terkuat.",
    "fame.title": "Hall of Fame", "fame.best": "Bos tertinggi", "fame.kills": "Bos dikalahkan", "fame.top": "Damage terbesar",
    "fame.locked": "Beli Hall of Fame agar tampil di daftar Guild. Rekor tetap dicatat.",
    "cam.out": "Perkecil (scroll)", "cam.in": "Perbesar (scroll)", "cam.fit": "Seluruh pulau", "cam.find": "Ke hero aktif",
    "perf.high": "Kualitas: tinggi", "perf.balanced": "Kualitas: seimbang", "perf.eco": "Kualitas: hemat",
    "perf.tip": (next) => `Tinggi: semua bergerak halus tapi window terus digambar ulang; seimbang: 5 frame per detik; hemat: CPU paling kecil · klik: ${next.replace("Kualitas: ", "")}`,
    "lang.tip": "Bahasa: Indonesia · klik untuk English",
    "ev.pass": (what, n) => `${what} lulus — serangan kritis!${n ? ` ${n} anak buah lenyap` : ""}`,
    "ev.fail": (what) => `${what} gagal — Slime King memanggil anak buah`,
    "ev.commit": "commit — peti harta!",
    "ev.push": "push — kembang api!",
    "guild.peek": "Klik: intip terminal",
    "guild.open": "Klik: buka · klik kanan: ganti karakter",
    "helper.task": "Menjalankan perintah", "helper.agent": "Membantu", "helper.live": "Aktif",
    "helper.bg": "latar belakang",
    "talk": "Bicara",
    "dlg.asks": (name) => `${name} bertanya`,
    "dlg.reply": "Tulis balasan…",
    "dlg.esc": "Esc · Tolak", "dlg.enter": "Enter · Pilih", "dlg.go": "Buka terminal", "close": "Tutup",
    "watch.output": "Output", "watch.command": "Perintah", "watch.procs": "Proses",
    "watch.nocmd": "(perintah tidak tercatat)",
    "watch.head": ["PID", "WAKTU", "CPU", "RAM", "PERINTAH"],
    "watch.ended": "Task sudah selesai: tidak ada proses yang berjalan.",
    "watch.done": "Selesai", "watch.running": "Berjalan", "watch.working": "Bekerja",
    "watch.noout": "Belum ada output.", "watch.nosteps": "Belum ada langkah.",
    "watch.agent": "Buka terminal agent",
    "ago.s": "d", "ago.m": "m", "ago.h": "j",
  },
};

export const LANGS = ["en", "id"];

export function lang() {
  let l = null;
  try { l = shared("herdventure.lang") ?? localStorage.getItem("lang"); } catch { /* the default */ }
  return WORDS[l] ? l : "en";
}

export function setLang(l) {
  localStorage.setItem("lang", l);
  setShared("herdventure.lang", l);  // every copy redraws in the new language
}

// tr("key", ...args): the word (or what its function makes of the args); English when a key is missing.
export function tr(key, ...args) {
  const w = WORDS[lang()][key] ?? WORDS.en[key];
  return typeof w === "function" ? w(...args) : w ?? key;
}
