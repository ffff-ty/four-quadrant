# 四象限 · 时间管理

一个给手机用的轻量时间管理网页（PWA）。灵感来自艾森豪威尔矩阵：先按「重要 / 紧急」把待办放进四个象限，再决定**立即做、计划做、减少做、避免做**。

- 不用注册、不用联网账号，任务只存在你自己的浏览器里
- 纯静态页面，没有任何后端依赖
- 可以「添加到主屏幕」，像 App 一样全屏打开（需要 https 或 localhost）

---

## 现在就能看

**电脑上打开：** <http://127.0.0.1:8123>

**手机上打开（同一 Wi-Fi）：** 双击 `start-server.cmd`，窗口里会打印本机 IP，用手机浏览器访问 `http://那串IP:8123` 即可。

> 如果手机打不开，多半是 Windows 防火墙拦了入站 8123 端口。用管理员 PowerShell 执行一次：
> `netsh advfirewall firewall add rule name="四象限 8123" dir=in action=allow protocol=TCP localport=8123`
> 另外，部分公司/校园 Wi-Fi 会隔离设备，手机和电脑互相访问不到，这种情况换手机热点即可。

## 界面预览

| 看板 · 浅色 | 看板 · 深色 |
| --- | --- |
| ![看板浅色](screenshots/board-light.png) | ![看板深色](screenshots/board-dark.png) |

| 新建任务 | 统计 |
| --- | --- |
| ![新建任务](screenshots/new-task.png) | ![统计](screenshots/stats.png) |

（截图里是演示数据，你自己打开时是空的。）

---

## 功能

| 功能 | 说明 |
| --- | --- |
| 四象限看板 | ②重要不紧急 / ①重要且紧急 / ④不重要不紧急 / ③紧急不重要，和原图一致；②在左上、①在右上 |
| 新建任务 | 标题、重要 / 紧急两个开关（自动归入象限）、截止日期 + 时间、备注 |
| 拖拽分类 | **长按卡片**约 0.2 秒后拖到别的象限（也可以直接拖卡片右下角的六个点手柄）；松手即改归类 |
| 完成 | 点卡片左侧圆圈勾选，任务收入该象限的「已完成」折叠区，可撤销 |
| 截止日期 | 显示「今天 18:00 / 明天 / 周六 / 12月17日 / 逾期 3 天」，临近到期变橙，逾期变红 |
| 统计 | 待办 / 今日到期 / 已逾期、近 7 天完成柱状图、四象限分布 |
| 外观 | 跟随系统 / 浅色 / 深色 |
| 备份 | 导出 JSON、导入 JSON（按 id 合并，不会覆盖现有任务） |

## 数据存放

任务保存在浏览器的 `localStorage`（键名 `fourq.tasks.v1`），**只在这一台设备、这一个浏览器里**，不会上传到任何服务器。

- 换手机、清理浏览器数据前，先去「设置 → 导出备份」
- 在同一台手机上用不同浏览器打开，数据是不共享的
- 用「无痕/隐私模式」打开，关闭后会丢失

## 安装到主屏幕（PWA）

浏览器只允许在 **https** 或 **localhost** 下注册 Service Worker，所以要真正「装」到手机、断网也能用，需要先把这些文件放到一个 https 地址上（见下一节）。放在局域网 http 地址下时，安卓 Chrome 仍可能提供「添加到主屏幕」，但只是普通书签，不具备离线能力。

安装方式：

- **安卓 Chrome**：地址栏右侧安装图标，或菜单 ⋮ →「添加到主屏幕」
- **iPhone Safari**：底部「分享」→「添加到主屏幕」

## 部署上线（约 5 分钟）

任选一个，都是免费的静态托管；**把整个 `timequad` 文件夹拖进去即可**，不需要构建步骤，也不用装任何软件。

### 方案 A：GitHub Pages（推荐，地址长期固定）

1. 登录 GitHub → 右上角 `+` → **New repository**
2. 仓库名填 `four-quadrant`（或任意英文名），可见性选 **Public**，其他都不要勾，点 **Create repository**
3. 在新仓库页面点 **uploading an existing file**
4. 打开本机的 `timequad` 文件夹，把里面的**所有文件和文件夹**（`index.html`、`styles.css`、`app.js`、`manifest.json`、`sw.js`、`icons`、`screenshots`、`README.md`、`start-server.cmd`、`tools`）一起拖进网页
5. 页面底部点 **Commit changes**
6. 仓库页 → **Settings** → 左侧 **Pages** → Source 选 **Deploy from a branch** → Branch 选 **main** / **/(root)** → **Save**
7. 等 1～2 分钟刷新本页，顶部会出现 `https://你的用户名.github.io/four-quadrant/`

打开这个地址，手机就能「添加到主屏幕」，并且断网可用。

> 更新版本时：重新上传改动过的文件并提交，然后把 `sw.js` 第一行的 `CACHE` 版本号改一下（例如 `fourq-v1.0.1`），用户下次打开就会拿到新版。

### 方案 B：Cloudflare Pages / Netlify

1. **Cloudflare Pages** — <https://pages.cloudflare.com> → 上传项目 → 拖入文件夹
2. **Netlify** — <https://app.netlify.com/drop> → 拖入文件夹

> 注意：部分公司网络会拦截 Cloudflare / Netlify 的域名，GitHub Pages 通常更容易访问。可以先在手机上试一下能否打开。

上线后拿到形如 `https://xxx.pages.dev` 的地址，手机打开 → 添加到主屏幕 → 之后断网也能用，数据仍在本机。

## 本地启动

```bash
# 任选一种，在 timequad 目录下执行
python -m http.server 8123 --bind 0.0.0.0
npx serve -l 8123 .
```

Windows 下直接双击 `start-server.cmd` 也可以。

## 文件结构

```
timequad/
├─ index.html            页面结构（四象限 / 统计 / 设置 / 任务面板）
├─ styles.css           全部样式，含浅色与深色两套变量
├─ app.js               全部逻辑：存储、渲染、拖拽、面板、统计、导入导出
├─ manifest.json         PWA 清单（名称、图标、启动方式）
├─ sw.js                Service Worker，离线缓存应用外壳
├─ icons/               桌面图标（192 / 512 / maskable / iOS）
├─ start-server.cmd     双击启动本地服务器
└─ tools/
   ├─ make_icons.py     重新生成图标
   └─ preview-check.mjs 无头浏览器自检（见下）
```

## 开发自检（可选）

`tools/preview-check.mjs` 会用 DevTools 协议启动无头 Edge，真实点击、输入、拖拽、切主题、断网重载，并输出 34 项检查与截图：

```bash
node tools/preview-check.mjs
```

需要本机装有 Microsoft Edge，并且静态服务器已在 8123 端口运行。截图与报告写到 `.preview/`。

## 已知限制

- 没有「到点弹通知」：浏览器后台通知在 iOS 上限制很多，当前版本只做页内的日期与逾期提示。需要强提醒可以配合系统日历。
- 数据不跨设备同步：这是刻意选择（无账号、无服务器）。需要同步就得加后端。
- 单个浏览器存储上限通常在 5MB 左右，纯文字任务足够用。
