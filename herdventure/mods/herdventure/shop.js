// The guild shop: an overlay (props { shop: true }) opened from the island's gold chip or the
// palette. Three tabs: Looks (dyes and titles to dress a hero in), Battle (potions and bombs for the
// bag), Guild (the Hall of Fame). It redraws only when something is clicked or the purse changes.

import { div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { closeOverlay, props } from "herdr";
import { HEROES, sprite } from "./sprites.js";
import { tr } from "./i18n.js";
import { guild, DYES, TITLES, PRICE, buy, buyItem, useItem, dress } from "./guild.js";

const GOLD = "#ffd23f";
const fmt = (n) => n.toLocaleString("en-US");

// The best of the Hall of Fame: [label, value] rows (the Guild list shows them too).
export function fame(stats) {
  const top = Object.entries(stats.dmg ?? {}).sort((a, b) => b[1] - a[1])[0];
  const hero = top && HEROES.find((h) => h.id === top[0]);
  return [
    [tr("fame.best"), stats.bestLv ? `Lv ${stats.bestLv}` : "—"],
    [tr("fame.kills"), fmt(stats.kills ?? 0)],
    [tr("fame.top"), hero ? `${hero.name} · ${fmt(Math.round(top[1]))}` : "—"],
  ];
}

export class Shop {
  constructor() {
    this.tab = ["looks", "battle", "guild"].includes(props()?.tab) ? props().tab : "looks";
    this.sel = HEROES[0].id;
    this.note = "";
    this.try = {};  // Looks being tried on in the preview: { dye, title }, bought or not
  }

  close() { closeOverlay(props().overlay); }

  // A button: act(cx) returns false when it could not be done (not enough gold, nothing left).
  btn(id, label, t, act, { strong = false, off = false } = {}) {
    return div().id(id).h(24).px(9).flex().flex_none().items_center().rounded(4).text_size(11.5)
      .bg(strong && !off ? t.accent : t.raised).text_color(off ? t.dim : strong ? t.chrome : t.foreground)
      .border_1().border_color(t.border)
      .when(!off, (e) => e.cursor_pointer().hover((s) => s.border_color(t.accent))
        .on_click((_e, cx) => { cx.stop_propagation(); const ok = act(cx); this.note = ok === false ? tr("shop.cant") : ""; cx.notify(); }))
      .child(label);
  }

  price(t, n, gold) { return div().flex_none().text_size(11).text_color(gold >= n ? GOLD : t.dim).child(`◆ ${fmt(n)}`); }

  // One ware's row: what it is, its price, and buy (or owned).
  ware(t, g, id, name, about, cost, swatch, pick) {
    const have = g.owned.includes(id);
    const [part, value] = id.split(":"), trying = Boolean(pick) && this.try[part] === value;
    return h_flex().id(`w-${id}`).gap(8).px(8).py(5).rounded(4).items_center()
      .bg(trying ? t.selected : t.surface).border_1().border_color(trying ? t.accent : t.border)
      .when(Boolean(pick), (e) => e.cursor_pointer().hover((s) => s.border_color(t.accent)).tooltip(tr("shop.tryTip"))
        .on_click((_e, cx) => { this.try = { ...this.try, [part]: trying ? undefined : value }; this.note = ""; cx.notify(); }))
      .when(Boolean(swatch), (e) => e.child(div().size(12).flex_none().rounded(6).bg(swatch).border_1().border_color(t.border)))
      .child(v_flex().flex_1().min_w(0)
        .child(div().text_size(12).text_color(swatch ?? t.foreground).child(name))
        .when(Boolean(about), (e) => e.child(div().text_size(10).text_color(t.dim).whitespace_normal().child(about))))
      .child(have ? div().flex_none().text_size(11).text_color(t.done).child(tr("shop.owned")) : this.price(t, cost, g.gold))
      .when(!have, (e) => e.child(this.btn(`buy-${id}`, tr("shop.buy"), t, () => buy(id, cost), { strong: true, off: g.gold < cost })));
  }

  looks(t, g) {
    const hero = HEROES.find((h) => h.id === this.sel);
    const d = g.dress[this.sel] ?? {};
    // What the preview shows: the hero's own looks, with anything being tried on over them.
    const tried = Object.entries(this.try).filter(([part, v]) => v && d[part] !== v);
    const look = { ...d, ...Object.fromEntries(tried) };
    const due = tried.filter(([part, v]) => !g.owned.includes(`${part}:${v}`)).reduce((n, [part]) => n + PRICE[part], 0);
    const wear = () => {
      if (g.gold < due) return false;
      for (const [part, v] of tried) {
        if (!g.owned.includes(`${part}:${v}`) && !buy(`${part}:${v}`, PRICE[part])) return false;
        dress(this.sel, part, v);
      }
      this.try = {};
    };
    const dyes = Object.keys(DYES).filter((k) => g.owned.includes(`dye:${k}`));
    const titles = TITLES.filter((k) => g.owned.includes(`title:${k}`));
    const pick = (id, label, on, act, color) => div().id(id).h(22).px(7).flex().items_center().rounded(4).cursor_pointer().text_size(11)
      .bg(on ? t.selected : t.raised).border_1().border_color(on ? t.accent : t.border).text_color(color ?? t.foreground)
      .hover((s) => s.border_color(t.accent)).on_click((_e, cx) => { act(); cx.notify(); }).child(label);
    return h_flex().flex_1().min_h(0).gap(12).items_start()
      .child(v_flex().id("shop-wares").flex_1().h_full().min_w(0).gap(4).overflow_y_scrollbar()
        .child(div().text_size(11).text_color(t.muted).child(tr("shop.dyes")))
        .children(Object.entries(DYES).map(([k, c]) => this.ware(t, g, `dye:${k}`, tr(`dye.${k}`), null, PRICE.dye, c, true)))
        .child(div().pt(6).text_size(11).text_color(t.muted).child(tr("shop.titles")))
        .children(TITLES.map((k) => this.ware(t, g, `title:${k}`, tr(`title.${k}`), null, PRICE.title, null, true))))
      .child(v_flex().w(300).flex_none().gap(8).p(10).rounded(6).bg(t.surface).border_1().border_color(t.border)
        .child(div().text_size(11).text_color(t.muted).child(tr("shop.dress")))
        .child(h_flex().flex_wrap().gap(4).children(HEROES.map((h) => div().id(`sel-${h.id}`).rounded(4).cursor_pointer()
          .bg(h.id === this.sel ? t.selected : t.raised).border_1().border_color(h.id === this.sel ? t.accent : t.border)
          .tooltip(`${h.name} · ${h.cls}`).on_click((_e, cx) => { this.sel = h.id; cx.notify(); })
          .child(sprite(h.id, "idle", 0, 0.75)))))
        // How it looks over the hero's head on the island.
        .child(v_flex().relative().items_center().gap(2).py(6).rounded(6).bg(t.raised).border_1().border_color(tried.length ? t.accent : t.border)
          .when(tried.length > 0, (e) => e.child(div().absolute().left(6).top(4).text_size(9.5).text_color(t.accent).child(tr("shop.preview"))))
          .when(Boolean(look.title), (e) => e.child(div().mt(10).px(3).rounded(2).bg("#00000088").text_size(10).font_semibold().text_color(DYES[look.dye] ?? "#e8d9a8").child(tr(`title.${look.title}`))))
          .child(div().when(!look.title, (e) => e.mt(10)).px(6).py(1).rounded(3).bg(t.chrome).border_1().border_color(t.border).text_size(11).text_color(DYES[look.dye] ?? t.foreground).child(hero.name))
          .child(sprite(hero.id, "idle", 0, 1.4)))
        .when(tried.length > 0, (e) => e.child(h_flex().gap(4).items_center()
          .child(this.btn("try-wear", due ? `${tr("shop.buyWear")} · ◆ ${fmt(due)}` : tr("shop.wear"), t, wear, { strong: true, off: g.gold < due }))
          .child(this.btn("try-undo", tr("shop.undo"), t, () => { this.try = {}; }))))
        .child(div().text_size(10.5).text_color(t.dim).child(tr("shop.dye")))
        .child(h_flex().flex_wrap().gap(4)
          .child(pick("dye-none", tr("shop.none"), !d.dye, () => dress(this.sel, "dye", null)))
          .children(dyes.map((k) => pick(`dye-${k}`, tr(`dye.${k}`), d.dye === k, () => dress(this.sel, "dye", k), DYES[k]))))
        .when(!dyes.length, (e) => e.child(div().text_size(10).text_color(t.dim).child(tr("shop.buyFirst"))))
        .child(div().text_size(10.5).text_color(t.dim).child(tr("shop.title")))
        .child(h_flex().flex_wrap().gap(4)
          .child(pick("title-none", tr("shop.none"), !d.title, () => dress(this.sel, "title", null)))
          .children(titles.map((k) => pick(`title-${k}`, tr(`title.${k}`), d.title === k, () => dress(this.sel, "title", k)))))
        .when(!titles.length, (e) => e.child(div().text_size(10).text_color(t.dim).child(tr("shop.buyFirst")))));
  }

  battle(t, g) {
    const item = (kind, glyph) => h_flex().gap(12).p(12).rounded(6).items_center().bg(t.surface).border_1().border_color(t.border)
      .child(div().size(40).flex_none().flex().items_center().justify_center().rounded(6).bg(t.raised).text_size(22).child(glyph))
      .child(v_flex().flex_1().min_w(0).gap(2)
        .child(div().text_size(13).font_semibold().child(tr(`item.${kind}`)))
        .child(div().text_size(11).text_color(t.dim).whitespace_normal().child(tr(`item.${kind}.about`))))
      .child(v_flex().flex_none().items_end().gap(4)
        .child(h_flex().gap(6).items_center()
          .child(div().text_size(11).text_color(t.muted).child(tr("shop.inBag", g.bag[kind] ?? 0)))
          .child(this.price(t, PRICE[kind], g.gold)))
        .child(h_flex().gap(4)
          .child(this.btn(`buy-${kind}`, tr("shop.buy"), t, () => buyItem(kind), { strong: true, off: g.gold < PRICE[kind] }))
          .child(this.btn(`use-${kind}`, tr("shop.use"), t, () => useItem(kind), { off: !(g.bag[kind] > 0) }))));
    return v_flex().flex_1().gap(8)
      .child(item("potion", "⚗"))
      .child(item("bomb", "✸"))
      .child(div().text_size(10.5).text_color(t.dim).whitespace_normal().child(tr("shop.battleNote")));
  }

  hall(t, g) {
    const have = g.owned.includes("fame");
    return v_flex().flex_1().gap(10)
      .child(this.ware(t, g, "fame", tr("item.fame"), tr("item.fame.about"), PRICE.fame))
      .child(v_flex().gap(6).p(12).rounded(6).bg(t.surface).border_1().border_color(have ? GOLD : t.border)
        .child(div().text_size(13).font_semibold().text_color(have ? GOLD : t.dim).child(`🏆 ${tr("fame.title")}`))
        .children(fame(g.stats).map(([k, v]) => h_flex().gap(8).text_size(12)
          .child(div().w(150).flex_none().text_color(t.muted).child(k))
          .child(div().text_color(have ? t.foreground : t.dim).child(v))))
        .when(!have, (e) => e.child(div().text_size(10.5).text_color(t.dim).child(tr("fame.locked")))));
  }

  render(t) {
    const g = guild();
    const tab = (id) => div().id(`tab-${id}`).px(12).h(26).flex().items_center().rounded(4).cursor_pointer().text_size(12)
      .bg(this.tab === id ? t.selected : "#00000000").border_1().border_color(this.tab === id ? t.accent : "#00000000")
      .text_color(this.tab === id ? t.accent : t.muted).hover((s) => s.text_color(t.accent))
      .on_click((_e, cx) => { this.tab = id; this.note = ""; cx.notify(); }).child(tr(`shop.tab.${id}`));
    return v_flex().size_full().p(14).gap(10).bg(t.chrome).border_2().border_color(t.accent).rounded(8).text_color(t.foreground)
      .child(h_flex().gap(10).items_center()
        .child(div().text_size(17).font_semibold().text_color(t.accent).child(tr("shop.name")))
        .child(div().px(8).py(2).rounded(4).bg(t.raised).text_size(13).font_semibold().text_color(GOLD).child(`◆ ${fmt(g.gold)}`))
        .child(div().flex_1())
        .child(this.btn("shop-close", tr("close"), t, () => this.close())))
      .child(h_flex().gap(4).child(tab("looks")).child(tab("battle")).child(tab("guild")))
      .child(v_flex().flex_1().min_h(0)
        .child(this.tab === "looks" ? this.looks(t, g) : this.tab === "battle" ? this.battle(t, g) : this.hall(t, g)))
      .child(div().h(16).text_size(11).text_color(t.blocked).child(this.note || tr("shop.earn")));
  }
}
