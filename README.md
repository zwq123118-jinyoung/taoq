# 桃气记账 🌸

一个记支出 / 收入 / 退款的手机记账本，**桃色卡通风格**：奶油粉底、渐变结余卡（带白圆与桃子水印）、错位旋转的快捷按钮、圆角图标 chip 明细行、底部弹出式记账面板。图标不用 emoji，是从同一套 SVG 线条光栅化出来的 PNG（分类 / 按钮 / 空状态全套统一）。

| 首页 | 记账面板 | 自绘日历 |
| --- | --- | --- |
| ![首页](docs/uvue-home.png) | ![记账面板](docs/uvue-sheet.png) | ![日历](docs/uvue-calendar.png) |

![选择器](docs/uvue-picker.png)

现在仓库里有**三条路线**，按需选一条（**只想马上用** → 装 A 的 APK；**继续开发** → 打开 C 的 `uniappx/`）：

| 路线 | 产物 | 现在能不能直接用 | 说明 |
| --- | --- | --- | --- |
| **C. uni-app x 工程（推荐继续开发）** | `uniappx/` → HBuilderX 运行 / 云打包 | ⚠️ 需本机 HBuilderX（免费） | 真原生渲染（uvue + uts），Android / iOS / 鸿蒙 / Web / 小程序一套代码 |
| **A. 原生壳 APK（本次已打好）** | `taoqi-ledger.apk`（53 KB） | ✅ 直接装手机 | WebView 壳 + 本机 SQLite，界面就是那份 H5，无需 Node/Android Studio 即可重打包 |
| **B. uni-app（vue3）工程** | `dist/build/app` 资源 → HBuilderX 云打包 | ⚠️ 需 HBuilderX + DCloud 账号 | 上一版方案：vue3 + WebView 内核，`plus.sqlite`；留作对照 |

---

## C. uni-app x 工程（推荐：真原生）

目录 `uniappx/`，纯 uni-app x（`.uvue` + `.uts`）。它和上一版的 vue3 uni-app 不是一回事：**渲染走原生**（不是 WebView），一套代码可出 Android / iOS / 鸿蒙 / Web / 微信小程序，体积和流畅度都比 WebView 壳好。

### 打开与出包（本机没有 HBuilderX，所以这里没有它的 APK）

uni-app x **不支持用 CLI 创建项目**，只能用 HBuilderX 打开工程：

1. 装 **HBuilderX**（4.31 起支持 uni-app x，建议最新版）
2. 「文件 → 打开目录」选本仓库的 `uniappx/`（不是仓库根目录）
3. 「运行 → 运行到手机或模拟器」或「运行到浏览器（Web）」即可看到界面

出 APK：HBuilderX 里打开 `uniappx/manifest.json` →「基础配置」点「重新获取」拿一个 DCloud `appid`（免费，需登录）→ 菜单「发行 → 原生 App-云打包」→ Android → 用公共测试证书 → 等几分钟，APK 落在 `unpackage/release/apk/`。

想上架就把「公共测试证书」换成自己的 `.keystore`，并补隐私政策。

### 目录

```
uniappx/
  App.uvue                     # 只有生命周期；uvue 不支持标签选择器，全局助手类放这里
  main.uts
  pages.json
  manifest.json                # 必须有 "uni-app-x": {} 节点，否则会被当成 js 版编译
  pages/index/index.uvue       # 唯一页面：首页 + 记账面板 + 选择器 + 日历
  utils/ledger.uts             # 账务口径（和 H5 版同一套规则：分、退款可退额、月度汇总）
  utils/db.uts                 # 存储层（目前 uni.setStorageSync；换 SQLite 只改这个文件）
  utils/backup.uts             # 导出 / 导入（走剪贴板，跨端行为一致、不要权限）
  static/icons/icon-*.png      # 应用图标（72/96/144/192）
  static/icons/ic-*.png        # 界面图标 85 张，由 .tools/makeIcons.js 从 H5 的 SVG 光栅化而来
```

### 存储为什么先用键值而不是 SQLite

uni-app x 没有内置 SQLite API，要么用插件市场的原生插件（u-sqlite 等），要么自己写 uts 原生库 —— 都会把「先跑起来看界面」拖成几天。所以现在账目存在 `uni.setStorageSync('taoqi-ledger-v1')`（几万条以内没问题），**读写全部收口在 `utils/db.uts` 的两个函数里**，将来接 SQLite 只替换实现，页面代码不用动。

### 已经做过的验证

uni-app x 的编译器在 HBuilderX 里，本机跑不了，所以我用四个脚本把能查的都查了：

```bash
node .tools/test-uts.js       # 60+ 条断言：ledger 规则 / db 存储 / backup 解析（真的跑源码）
node .tools/check-uvue.js     # 模板标签成对、class 都有样式、括号平衡、模板标识符存在
node .tools/typecheck-uts.js  # TypeScript strict 检查 uts（UTSJSONObject / uni 用 shim 声明）
node .tools/preview-uvue.js   # .uvue → 浏览器 HTML，本机预览排版（产物 .tmp/uvue-preview.html）
```

`test-uts.js` 不是「看着对」：它用 babel 把 `.uts` 当 TS 剥类型转成 CJS，在 vm 沙箱里注入 `UTSJSONObject`（`getString/getNumber/...`）和 `uni` 桩，然后实际调用 `toCents`、`refundableOf`、`parseBackupText` 这些函数断言结果。开发过程中它抓出过两个真 bug（收入也能算出可退金额、`2026/12/03` 这种斜杠日期能混进账目），都已修。

### 已知限制

- 本机没有安卓设备和 HBuilderX，**这个工程没有被真机跑过**；首次在 HBuilderX 里点运行时请重点看：金额输入、分类格子换行、日历翻月、剪贴板导出导入
- uvue 的 CSS 是 Web CSS 的子集：只有 flex 布局、只能 class 选择器、不能继承、没有伪元素。图标因此改成**图片**（`static/icons/ic-*.png`，由 `.tools/makeIcons.js` 用 sharp 把 H5 里那套 SVG `symbol` 光栅化，颜色分 soft / pink / green / amber / blue），这样和 H5 版是同一套线条
- 唯一没法复刻的是 H5 那张「圆点纸纹」背景：uvue 不能平铺背景图，所以原生版底色是纯奶油粉 `#fff7fa`；渐变（`background-image: linear-gradient`）保留在结余卡与主按钮上，万一某端不支持会自动退回纯色
- 导出的是剪贴板 JSON；要「选文件导入」需要 `uni.chooseFile`（App 端要做原生插件）

### uvue 排版踩过的坑（改样式前先看这几条）

- **不支持兄弟选择器**（`.a + .a`）：卡片之间用空的间隔 `<view class="xxx-gap">`
- **`overflow: hidden` 会把 flex 子项的最小高度变成 0**，于是卡片被压扁、统计行被裁掉 → 给容器加 `flex-shrink: 0`
- **滚动区要 `flex: 1` + `height: 0`**，只用 `flex: 1` 的话内容会把父级撑高（web 里 `min-height: auto` 的坑在 uvue 同样存在）
- **`position` 默认是 `relative`**（和 web 不同），所以绝对定位的装饰（结余卡的白圆、桃子水印）会被父级 `overflow: hidden` 正常裁掉
- 模板里只能用 `class`，`:class` 请用字符串拼接（`'cat-img' + (on ? ' cat-img-on' : '')`），不要用对象/数组语法
---

## A. 直接安装的 APK（WebView 壳，备选）

> 这个壳的界面（同一套设计，WebView 版）：![壳首页](docs/v2-home.png) ![壳记账面板](docs/v3-sheet.png) ![壳日历](docs/v3-calendar.png)

**文件**：根目录 `taoqi-ledger.apk`

- 包名 `com.taoqi.ledger`，versionName `1.0.0`（versionCode 100），minSdk 21，targetSdk 34
- 签名：`v1 + v2 + v3` 全部通过（`apksigner verify` 已校验），证书 CN=`Taoqi Ledger`，口令 `taoqi123456`，库在 `.tools/taoqi-release.jks`
- 体积 53 KB，无任何联网权限（Manifest 里只有启动 Activity 声明，**不申请网络、存储、定位等任何权限**）

### 安装

1. 把 `taoqi-ledger.apk` 传到手机（微信文件传输助手 / 数据线 / 网盘都行）
2. 点开安装，系统提示「未知来源应用」时允许一次
3. 桌面出现「桃气记账」图标，点开即用

> 自签证书第一次安装会提示风险，属正常现象。想上应用商店需要换正式证书并做软著/隐私政策，见文末。

### 功能

- 记支出 / 收入 / 退款；退款**必须关联原支出**，累计退款不能超过该笔支出（超出会拦下并提示剩余可退金额）
- 分类：支出 8 类、收入 5 类、退款 3 类；金额按「**分**」存整数，避免浮点误差
- **分类可自定义**：选「其他 / 其他退款」时会弹出虚线输入框，自己写分类名（奶茶、宠物……），保存后自动变成分类格子长期记住（每类最多记 6 个）
- **所有下拉都能输入检索**：关联原支出可按分类/备注/金额搜，月份可按 `2026-1` 搜，日期是自绘日历（翻月 + 今天/昨天/前天）
- 按月份看明细，按 全部 / 支出 / 收入 / 退款 过滤；本月收入、支出（已扣退款）、结余实时汇总
- 删除支出时，关联的退款一并删除，避免账目失真
- 顶部向下滑动（首页上半屏）可快速打开记账面板
- 导出备份 → 在手机的 `Download/TaoqiBackup/桃气记账备份-日期.json`；也可走剪贴板
- 导入备份 → 读剪贴板里的备份 JSON（整表替换，会二次确认）

### 界面

- **样式只有一个来源**：`.tools/h5/app.css`（改配色 / 圆角 / 阴影 / 间距都改这里），`makeH5.js` 把它注入 `assets/index.html`，不用碰能自动生成的文件
- **没有原生控件**：`<select>`、`<input type="date">` 全部换掉了 —— 它们在安卓 WebView 里弹出的选择器各自一个样、还带系统蓝高亮。现在月份、关联原支出、日期都是自绘的下拉（圆角面板 + 淡粉描边 + 弹入动画），面板里带搜索框，敲字即时过滤
- **图标是内联 SVG sprite**（25 个 `symbol`，描边圆头风）：分类图标、按钮图标、空状态桃子都是矢量绘制，不用 emoji、不依赖图标字体，所以不会出现「某个 emoji 在不同手机上变成白块 / 方框」
- **字体**：`PingFang SC` → `HarmonyOS Sans SC` → `MiSans` → `Source Han Sans SC` → `Noto Sans CJK SC` → `Microsoft YaHei` → 系统默认依次回退；金额统一 `tabular-nums` 等宽数字，纵向数字对得齐
- **弹窗**：底部滑出面板 + 半透明遮罩；点遮罩、点右上 ×、按返回键都能关（返回键由 `MainActivity.onBackPressed` 先问页面有没有面板）
- **老 WebView 兜底**：`flex gap`、`inset`、`clamp()`、`env(safe-area-inset-*)` 都留了回退写法，Android 5/6 的旧 Chromium 排版也不会塌
- **深色系统 / 折叠屏**：暂未适配，后续可加 `prefers-color-scheme` 与最大宽度约束

数据全部在本机：`/data/data/com.taoqi.ledger/databases/taoqi_ledger.db`，表 `entries`（`id/type/cents/category/date/memo/refund_for/created`，`date` 与 `refund_for` 建了索引）。自定义分类名只存在 App 内的 `localStorage`（键 `taoqi-custom-cats-v1`，每类最多 6 个），不写数据库，换手机需要重新记一次。

### 重新打包（不需要 Android Studio / Gradle）

工具链已经下好放在 `.tools/`（JDK 17 + build-tools r34 + platform-34 android.jar），改完代码执行：

```bash
bash .tools/build-apk.sh
```

脚本做 7 步：生成 H5（`node .tools/makeH5.js`）→ aapt2 编译/链接资源 → javac → d8 转 dex → 塞进 APK 并 zipalign → apksigner 签名 → 校验，最后在根目录产出 `taoqi-ledger.apk`。

相关目录：

```
android/
  AndroidManifest.xml            # 只有启动 Activity，无任何权限
  res/values/strings.xml         # 应用名「桃气记账」
  res/mipmap-*/ic_launcher.png   # 图标（node 脚本画的，非二进制素材）
  src/com/taoqi/ledger/MainActivity.java   # WebView + JS 桥（SQLite / 剪贴板 / 导出）
  src/assets/index.html          # ⚠️ 自动生成，别手改；改 .tools 里的源文件
.tools/
  h5/app.css                     # 唯一样式来源（桃色卡通主题、组件样式全在这）
  h5/shell.html                  # H5 结构 + 22 个 SVG 图标 symbol
  h5/page.js                     # 页面逻辑（原生 DOM，无框架无构建）
  h5/mock-bridge.js              # 桌面调试用的假原生桥
  makeH5.js                      # 样式 + ledger 规则 + page.js → assets/index.html
  makeIcon.js                    # 生成五种密度的启动图标
  makeMock.js                    # 生成 .tmp/mock.html（带假桥，浏览器里验 SQLite 路径）
  build-apk.sh                   # 一把梭打包
  jdk/ bt/ platform/ dl/         # 下载的工具链与压缩包（.gitignore 已忽略）
```

`src/common/ledger.js`（分类、元→分、退款可退金额、月度汇总、排序）是 A、B 两条路线**共用的唯一账务口径**，改规则只改这里，`makeH5.js` 会把它去掉 `export` 后注入 H5。

---

## B. uni-app（vue3）工程（上一版方案）

> 这是「uni-app x」之前的一版：vue3 + WebView 内核 + `plus.sqlite`。留作对照与备选；新开发建议走路线 C。

```bash
# 依赖已装好；换机器时：
npm install --registry=https://registry.npmmirror.com

# 浏览器预览（数据存 localStorage，不是 SQLite）
npm run dev:h5

# App 端调试：产出 dist/dev/app，用 HBuilderX 打开这个目录跑真机/模拟器
npm run dev:app

# 微信小程序：产出 dist/dev/mp-weixin，用微信开发者工具导入
npm run dev:mp-weixin
```

打包安卓 APK：

1. 用 **HBuilderX** 打开本项目根目录（不是 `dist`）
2. 打开 `manifest.json` → 基础配置 → 点「重新获取」拿一个 DCloud `appid`（免费，需登录 DCloud 账号）
3. 菜单「发行」→「原生 App-云打包」→ 选 Android → 用公共测试证书（或自己的 `.keystore`）
4. 等几分钟，APK 落在 `unpackage/release/apk/`

补充说明：

- `npm run build:app` 只产出 `dist/build/app` 的**资源**，uni-app 没法纯命令行直接出 APK，最后一步要么云打包、要么走离线 SDK
- 离线打包：下载 Android 离线 SDK + Android Studio，把 `dist/build/app` 资源放进工程，改 `dcloud_control.xml` 里的 appid
- B 路线里 App 端用 `plus.sqlite`（`_doc/taoqi_ledger.db`），H5 / 小程序退回 `uni.setStorageSync('taoqi-ledger-v1', 数组)`

---

## 已验证 / 未验证

**已实测通过**（桌面 Chromium 打开 `android/src/assets/index.html`，并用 `.tmp/mock.html` 的假原生桥跑通了设备才走的 SQLite 分支）：

- 记支出 12.34 → 结余 `¥-12.34`、支出 `¥12.34`，列表显示「餐饮 · 早餐 / 2026-12-07 · 支出 / -¥12.34」
- 记收入 300 → 收入 `¥300.00`、结余 `¥287.66`
- 退款 2.00 关联原支出 → 支出变 `¥10.34`（12.34−2.00）、退款行显示「已关联原支出 / +¥2.00」
- 退款填 100（超额）→ 被拦下：`退款金额超过这笔支出尚未退回的 ¥10.34`，不落库、面板不关
- 导出备份 → 走原生桥 `saveBackup`，提示 `已保存到 Download/TaoqiBackup/桃气记账备份-2026-12-07.json`，备份 JSON 599 字节
- 导入备份（剪贴板）→ 3 条里非法的那条（`cents: -3`）被过滤，提示「导入完成，共 2 条」，月份下拉自动补上 `2026-11`，切月后明细与汇总正确（收入 10 / 支出 5 / 结余 5）
- 删除记录 → `已删除`，列表与汇总同步刷新
- 界面改版后复测：筛选 chip（全部/支出/收入/退款）切换正确、点遮罩关面板且解除页面滚动锁、`window.confirm` 删除确认
- 下拉与自定义分类（`.tmp/mock.html` 的 SQLite 分支）：月份检索 `2026-1` 命中、无结果显示「没有匹配的月份」；退款下拉 3 个可退支出，搜「购物」只剩 1 条，搜 `zzz` 显示「没搜到，换个词试试」；日历 31 天、点「昨天」日期变 `2026/12/06`；分类选「其他」后自定义输入框出现，写入「奶茶」保存成功，再次打开分类格里已经多了「奶茶」这一格（`taoqi-custom-cats-v1` 记住）
- 记账主流程（mock 桥）：支出 20 → 结余 `¥-20.00`；退款 5 → 支出 `¥15.00`、结余 `¥-15.00`、2 条记录；退款 999 被拦下（`退款超过这笔支出尚未退回的 ¥15.00`），面板不关、不落库
- APK：`aapt2 dump badging` 包名/版本/图标/启动 Activity 正确；`apksigner verify --verbose` 显示 v1/v2/v3 全通过（SHA-256 `cd55adff…c56a2f5`）；解包确认 `assets/index.html` 与 `classes.dex` 都已包含最新代码，且新控件（`monthBtn`、`calGrid`、`refundBtn`、`customCat`）都在里面

**未验证**（本机没有安卓设备，也没有 adb / 模拟器）：APK 在真机上的安装与实际点击。首次装到手机后建议按上面「功能」逐条点一遍，尤其：保存、超额退款拦截、导出到 `Download/TaoqiBackup`、剪贴板导入。

另外本会话沙箱禁止 Node 用**管道 stdio** 起子进程（`spawn EPERM`），esbuild 必须走管道，所以 `npm run build:h5` 在这里跑不起来；B 路线的那几个命令请在你本机普通终端或 HBuilderX 里执行。

---

## 下一步可以加

- 月度图表（分类饼图 / 趋势折线），H5 里直接上 canvas 或 `uCharts`
- 导入支付宝、微信账单 CSV，自动归类
- 多账本、预算提醒、分类自定义、搜索
- 备份文件「选文件导入」而不只靠剪贴板（需要 `ACTION_OPEN_DOCUMENT` + 一次文件读取）
- 上架：换正式签名证书、加隐私政策、软著；国内商店对记账类 App 要求「不强制联网、数据本地」这类说明
