# 第三方授權聲明（Third-Party Notices）

本專案「數字閘門跑酷」網頁版（gate-runner）內含或參考下列第三方素材／授權。完整遊戲素材授權亦請見製作名單畫面與既有 `ASSETS-LICENSES` 說明（若有）。

## 程序化特效視覺語彙參考

### 00GameDevs VFX Library

- 專案：https://github.com/00vchannel/00GameDevs-VFX-Library
- 授權：MIT License
- 著作權：Copyright (c) 2026 00GameDevs (@00vchannel)

本倉庫 **未直接引入／販售** 該函式庫的 Three.js 特效模組、runtime、網站 UI、商標、頭像或宣傳圖。

`js/vfx-pro.js` 與既有 `js/fx.js` 的升級為 **自製** Canvas 2D（與可選輕量 WebGL2 全螢幕衝擊閃）程序化特效，僅在藝術原則上對齊該函式庫常見的分層火花、冠冕焰、衝擊波環、色差衝擊幀與護盾光環語彙，以便在 **無建置步驟、GitHub Pages、iPhone Safari、Service Worker 離線** 的前提下維持可讀性與效能。

若未來改為 Path A（直接 vendor 選定低負載特效），必須同時保留下列 MIT 聲明與 Three.js 授權全文，並更新 `sw.js` 快取清單。

原文 MIT（00GameDevs）：

```
MIT License

Copyright (c) 2026 00GameDevs (@00vchannel)

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

網站 UI、品牌 Logo、作者頭像與宣傳圖 **不在** 上述授權範圍內，本專案亦不使用它們。

## 既有遊戲素材（摘要）

- Pixel Effects Pack by CodeManu — CC-BY 4.0（需署名；見製作名單）
- Pixel VFX Essentials — IceMaan（免署名）
- Buff & Debuff Icon Pack — Akami（CC0）
- Particle Pack、Toon Characters、音效 — Kenney（CC0）
- 5 Chiptunes (Action) — Juhani Junkala（CC0）
- Boss death atlas 相關圖框 — CC0（見 atlas 內註記）
