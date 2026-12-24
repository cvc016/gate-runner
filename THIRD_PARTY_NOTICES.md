# 第三方授權聲明（Third-Party Notices）

本專案「數字閘門跑酷」網頁版（gate-runner）內含或參考下列第三方素材／授權。完整遊戲素材授權亦請見製作名單畫面與既有 `ASSETS-LICENSES` 說明（若有）。

## 程序化特效視覺語彙參考

### 00GameDevs VFX Library

- 專案：https://github.com/00vchannel/00GameDevs-VFX-Library
- 授權：MIT License
- 著作權：Copyright (c) 2026 00GameDevs (@00vchannel)

本倉庫 **未直接引入** 該函式庫的 Three.js 特效模組、`runtime/legacy.js`（約數 MB）、網站 UI、商標、頭像或宣傳圖。

`js/vfx-pro.js` 為自製透明 WebGL2 GLSL overlay（失敗時退回 Canvas 2D）。其中火焰侵蝕（flame erosion）、熱度色階（`heatedRock`／`fireColor`，對照 `runtime/starfire.js`）、火焰團塊輪廓與冷卻侵蝕、領域扭曲熱度（對照 `runtime/flameMagicBolt.js` 的 domain-warp FBM）、FBM 分層、三層閃電帶與中點折線（對照 `runtime/darkLightning.js` 的 core／inner／outer、`fillMidpointBolt` 與 jagged tube）、衝擊環與護盾 SDF 語彙，是依該函式庫 MIT 授權原始碼中的數學與著色手法 **改編** 而成，不是逐檔複製 runtime 或 Three.js 模組。改編範圍僅限程序化視覺數學，以維持 **無建置步驟、GitHub Pages、iPhone Safari、Service Worker 離線**，新增執行期遠低於 250 KB。

下列 MIT 聲明適用於上述改編所依據的 00GameDevs 原始碼。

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
