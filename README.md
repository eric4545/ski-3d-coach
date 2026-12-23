# 3D 滑雪／單板教學

互動 3D 教學工具（Three.js r128＋glTF 骨架人體模型），用嚟理解滑雪同單板動作背後嘅生物力學。

| 頁面 | 內容 |
|---|---|
| [`ski/`](ski/) | 犁式、平行、Carving、蘑菇、短彎、Pivot slip、斜滑降＋Garland、提內腳 drill |
| [`snowboard/`](snowboard/) | Side slip、斜滑降＋Garland、Skid、動態、Carving、極限低 Carve、Ollie／Nollie、Butter、Switch |
| [`resort/`](resort/) | 🧭 雪場實用技能：穿戴（由內到外）、上落吊椅（雙板／單板）、出錯點算、纜車廂／魔毯／拉索、跌倒起身、雪場規則 |
| [`wax/`](wax/) | 🕯 打蠟同邊刃保養：免熨斗打蠟、山上補蠟、除鏽防鏽、滑完／收季、熱蠟 |

## 功能

- **簡易／詳細模式**：預設簡易，只顯示 CoM 同受力 edge；詳細模式先開肌肉、力線、數字
- **正確 vs 錯誤**：左右分屏同步播放，正確同揀咗嘅錯誤站位並排對比
- **睇之前諗一諗**：每個動作有 2 條引導問題（可以睇答案）、一句重點、一句「雪上點練」；播完第一個循環會彈出重點

- 360° 拖動／縮放，多個預設鏡頭
- 肌肉發力熱圖，自動判斷向心（縮短發力）／離心（拉長對抗）／等長（固定撐住）
- CoM 軌跡、GRF 力線、傾斜角弧、受力 edge
- 腳掌壓力中心（CoP）同前後／左右重量分配
- 板彎曲（反拱）：受力 + 立刃時板會彎成 `曲率 = tanθ / R`（轉彎半徑 = R·cosθ），可以揀真實／誇張 ×4／關
- 板壓力點：雪板／單板上面嘅壓力分佈（白 → 橙 → 紅），紅色箭咀 = 板上壓力中心；跟住階段由板頭移去板尾
- 可調身高、板長、sidecut R、坡度、速度；用 `tan θ = v²/(g·r)` 同 `r = R·cos(edge)` 計傾斜同彎半徑
- 站位錯誤模擬（坐後、太前、屈腰、上身帶轉等）
- 鳥瞰圖：成個動作由開始到完嘅 CoM 路線（按階段上色）、板痕、板方向，㩒地圖可以跳去該時刻

## 語言

| 檔案 | 語言 | 用語 |
|---|---|---|
| `index.html` | 廣東話（香港） | 雙板／單板、Carving、toeside／heelside 等英文術語夾雜 |
| `zh-tw.html` | 繁體中文（台灣） | 刻滑、立刃、前刃／後刃、推坡（落葉飄）、小迴轉、膕旁肌 |
| `zh-cn.html` | 简体中文（中国大陆） | 刻滑、立刃、前刃／后刃、推坡、猫跳、小回转、腘绳肌 |
| `en.html` | English | toeside／heelside、edge angle、angulation |

開 `index.html` 時，瀏覽器語言係台灣／大陸中文會自動轉去對應版本；右上角可以手動切換。翻譯來源：`i18n/` 目錄（`build.py` 由香港版生成其他語言）。

## 本地執行

純靜態檔案，冇 build step：

```bash
npx serve .
```

## 部署（GitHub Pages）

Settings → Pages → Source 揀 **Deploy from a branch** → `main` / `(root)`。

## 第三方素材

人體模型 `xbot.json` 由 [three.js examples](https://github.com/mrdoob/three.js/tree/r128/examples/models/gltf) 嘅 `Xbot.glb`（Mixamo 角色）轉換而成，已移除動畫。

## 免責

肌肉發力係根據生物力學原理整嘅示意模型（相對值），唔係實測 EMG；動作係程序生成嘅理想化示範。

## 🏋️ 3D 健身動作參考（`gym/`）

器械同滑雪／單板輔助動作嘅 3D 示範（廣東話）：

- 28 個動作：9 部器械（腿推、胸推、高位下拉、划船、肩推、腿後腱、髖外展／內收、提踵）、熱身、核心、滑雪專項
- 邊條肌肉發力，同埋而家係向心、離心定等長
- 器械節奏：Strength／Power／Endurance
- 正確 vs 錯誤分屏，紅圈標住出錯位置，自動轉去睇得清嘅角度
- 每個動作都講埋對雙板同單板有咩用

`gym/rig.js` 喺共用 rig 上面加咗鎖骨控制（聳肩錯誤用）。

## 🧪 測試

用 Node 18+ 或 Bun：

```sh
npm install && npx playwright install chromium
npm test                 # 或者：bun tests/smoke.test.mjs
CHROME=/usr/bin/google-chrome THREE_DIR=/dir/with/three.min.js+GLTFLoader.js npm test   # 離線
```

檢查全部語言版本：冇 JS 錯誤、每個級數、Carving 關節角度選單、錯誤流程、手機 390 px 唔會闊過畫面；雪場實用技能每個單元、每一步、上一步／下一步、示意圖、完成度、情境題、轉語言；健身頁每個動作；首頁連結。
