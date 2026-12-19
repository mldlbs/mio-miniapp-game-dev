# 单文件构建与部署 SOP

> **核心教训**：多文件构建在弱网链路丢包失败率翻倍。单文件 = 1 请求 = 最稳。

---

## 1. 单文件构建

### 为什么单文件

| 方案 | 请求数 | 弱网表现 |
|---|---|---|
| 多文件（Vite build） | 4+ 请求 | 20% 丢包链路下失败率翻倍 |
| 单文件（build:single） | 1 请求 | 稳 |

**禁用多文件 `npm run build`，只用 `npm run build:single`。**

### 构建命令

```bash
# Windows/Git Bash 环境坑：safe-delete shim 会拦 fs.rmSync(dist)
CODEBUDDY_SAFE_DELETE_ENABLED=0 SAFE_DELETE_ENABLED=0 npm run build:single
```

### 产物检查

```bash
# 确认是单文件（index.html 应该 ~700KB+，只有内联 script）
ls -la dist/
# index.html  ~725KB (gzip ~187KB)
# lobby.html  ~14KB
# merge.html  ~39KB (如有合成游戏)
# xiaohei.glb ~1MB (仅 ?scene=glb 按需请求)
```

**验证单文件**：
```bash
# 确认只有一个 <script> 标签，没有外部 JS 引用
grep -c '<script' dist/index.html  # 应该是 1（内联）
grep 'src=' dist/index.html | grep -v 'data:'  # 应该为空
```

### 构建脚本核心逻辑

```js
// scripts/build-single.js 核心思路
// 1. 先跑 Vite build（多文件）到临时目录
// 2. 把所有 JS/CSS/小图片内联进 HTML
// 3. 输出单文件到 dist/
// 4. 删除临时目录

// 多入口支持（如 lobby + game + merge）
const entries = ['index.html', 'lobby.html', 'merge.html'];
// 每个入口独立内联，各自一个单文件
```

---

## 2. 部署流程

### 四步发布

```
① 自测 → ② 构建单文件 → ③ 上传 → ④ 验证
```

#### ① 自测

```bash
npm test              # 单元测试（如 76 项）
# 改了逻辑才跑 e2e（真 Chrome，较慢）
npm run e2e           # 如 8 组（含 Telegram 模拟）
```

**坑**：跑 `npm run e2e:direct` 会触发它内部的 `npm run build`（多文件版）污染 dist！
**对策**：跑过 e2e 后，上传前必须重新 `build:single` 并确认 index.html ~700KB/单 script 标签。

#### ② 构建单文件

```bash
CODEBUDDY_SAFE_DELETE_ENABLED=0 SAFE_DELETE_ENABLED=0 npm run build:single
```

#### ③ 上传

```bash
# 先备份
ssh root@<server> "cd /opt/<app>/client && cp -a dist dist.bak.$(date +%Y%m%d%H%M)"

# 上传
scp -r dist/* root@<server>:/opt/<app>/client/dist/

# 只改了 server/ 才需要重启
# scp server/signaling.js root@<server>:/opt/<app>/server/
# ssh root@<server> "systemctl restart <app>.service"  # 断线约 3 秒
```

**判上传成功只认源站 md5，不看 shell `$?`**：`scp ... | grep ...` 的退出码是管道最后一个命令（grep）的，传输失败也会被掩盖。上传后必须在源站取 md5 与本地逐字节比对。

**部署前三件事（2.7.0 补）**：

1. **重新核实线上当前 md5**——记忆/台账可能过期，别拿旧记录当现状；备份前先记下线上真实版本。
2. **只部署已验证产物**——未验证/未收口的改动不混入；同一源码重复 `build:single` 得同一 md5 → 证明源码未变、产物可复现。
3. **纯静态更新不 restart server**；只有改了 server/ 才 scp + restart。

**SSH key 示例**：
```bash
ssh -i C:/Users/<user>/.ssh/id_rsa_mio -p 8091 root@<server-ip>
```

#### ④ 验证

```bash
# 绕过本机 DNS 缓存，直连 CDN IP
curl --resolve <domain>:443:<cdn-ip> https://<domain>/healthz
# 期望 200

curl --resolve <domain>:443:<cdn-ip> -s -o /dev/null -w "%{size_download}" https://<domain>/
# 期望 ~187000 (gzip 后的 HTML 大小)
```

**真浏览器验证**：
- HUD 显示「信令在线」
- 控制台零报错
- 功能正常（如合成、P2P 连接）
- 帧率正常

---

## 3. Cloudflare 加速（两个必做开关）

### ① 关 HTTP/3

路径：Cloudflare → 网络 → HTTP/3

**原因**：Chrome QUIC 在 20% 丢包链路会卡 30 秒。关闭后首屏从 35s → 4s。

**复查**：关掉不是一劳永逸。若响应头里重新出现 `alt-svc: h3=":443"`，说明又被打开了（面板回滚/平台默认变更），
要重新关一次再复测首屏。别在用户反馈卡顿后才想起查这个。

### ② Cache Rule

路径：Cloudflare → 规则 → Cache Rules

```
主机名 = <your-domain>
→ 缓存资格：符合条件时缓存
→ Edge TTL：60 秒
```

**原因**：免费版默认不缓存 HTML。配后秒开，部署后最多 60s 生效。

**急则后台 purge**：Cloudflare → 缓存 → 清除缓存。

---

## 4. 隧道路由（不在服务器上改）

```
# cloudflared config.yml 改了不生效（远程托管）
# 路由在 Zero Trust → Tunnels → <tunnel> → Public Hostname 配：
#   <your-domain> → http://localhost:<port>
```

---

## 5. 回滚

```bash
ssh root@<server>
cd /opt/<app>/client
rm -rf dist
mv dist.bak.<timestamp> dist
```

**回滚不需要重启**（因为只换了静态文件，server 没动）。
**但后端回滚必须重启并复核 data 未被改动**（`systemctl restart` 后比对 `data/*.json` 的 mtime 与内容）。

### 5.1 版本判定：只认 md5，不认"看起来像"

线上到底是哪一版，**唯一可信证据是源站产物的 md5**（多入口就多路都取），
再配合边缘返回的体积交叉验证。以下都不能作为版本依据：

| 不可信依据 | 为什么会骗你 |
|---|---|
| 响应头时间戳 / `Last-Modified` | CDN 缓存与源站时钟不一致 |
| 本地构建时间 | 构建了不等于上传了 |
| 「我改了 CSS，看到新样式了」 | 边缘 60s 缓存内看到的是旧版 |
| 页面某个新增属性存在 | 只能证明「不早于某版」，无法区分相邻两版 |

**相邻两版只差几个字符时，任何单一表面特征都无法区分**——实战里 `overscroll-behavior: contain`
这类边缘标记只能把「15:12 之前」和之后分开，无法区分其后两个版本。判版本必须两路 md5 全对。

### 5.2 回滚点台账（没有台账就没有回滚）

备份命令生成 `dist.bak.YYYYMMDDHHMM`，但**光有时间戳没用**：三天后你无法知道哪个备份对应哪一版。

每建一个回滚点，立刻在台账里记一行：

```md
| 回滚点 | 对应 md5 | 说明 |
|---|---|---|
| dist.bak.202612091602 | f968fece… | 本次部署前（v4 双灵相处态上线前） |
| dist.bak.202612091257 | e5ef7c49… | P1 收口版 |
```

规则：

1. 台账里必须有 **md5**，否则回滚时只能靠猜。
2. 每次部署前新建回滚点，**不要覆盖**旧备份；至少保留最近 3–5 个。
3. 后端改动单独记回滚点（`server/shared/data.bak.<ts>`），并在台账里标注「需 restart」。
4. 回滚后立刻取一次 md5，确认回到了台账里那一版——**回滚也要验收**。

---

## 6. 单文件体积预算

| 资产 | 体积 | 说明 |
|---|---|---|
| index.html | ~725KB (gzip 187KB) | 主页 + 所有 JS/CSS 内联 |
| lobby.html | ~14KB | 大堂页 |
| merge.html | ~39-93KB (gzip 75-100KB) | 合成游戏页（含美术资产） |
| .glb 模型 | ~1MB | 仅 ?scene=glb 按需请求 |

**单文件 HTML gzip 预算**：
- 纯逻辑（无美术）：< 40KB gzip
- 含 6 只灵兽 + 底图：< 100KB gzip
- 超预算对策：底图转 WebP q45@720w（141KB → 43KB）

---

## 7. 环境坑清单（Windows / Git Bash）

| 坑 | 症状 | 对策 |
|---|---|---|
| safe-delete shim | `fs.rmSync(dist)` 被拦，构建失败 | `CODEBUDDY_SAFE_DELETE_ENABLED=0 SAFE_DELETE_ENABLED=0 npm run build:single` |
| python http.server 占句柄 | EBUSY: resource busy or locked | 先停掉 `kill <PID>` 再构建 |
| bpy 装不上 | 官方源慢、镜像 502 | 用便携版 Blender exe 无头运行 |
| e2e 污染 dist | e2e 内部跑 `npm run build`（多文件） | 跑过 e2e 后重新 `build:single` |
| Chrome 禁用端口 | `net::ERR_UNSAFE_PORT` | 某些端口（如 1723）被 Chrome 禁用，换端口或单独重跑 |
| Vite HMR 不生效 | 改了文件但 dev server 没更新 | `npm run build` + 静态服务验证（HMR 对某些模块更新不生效） |
| 时间戳格式串 | `%Y%m%d%H%M` 被安全策略误判 | PowerShell: `Get-Date -Format yyyyMMddHHmm` |

---

## 8. 上线前最终清单

- [ ] npm test 全绿
- [ ] 部署前重新实测线上当前 md5（不靠记忆/台账）
- [ ] 重复 build:single md5 一致（可复现）或已确认产物与源码对应
- [ ] 仅部署已验证产物（未验证/未收口改动不混入）
- [ ] build:single 产物是单文件（1 个 `<script>` 标签）
- [ ] 备份旧 dist（dist.bak.<timestamp>）**并写入回滚台账（含 md5）**
- [ ] 上传成功以源站 md5 逐字节一致为准（不信 shell `$?`）
- [ ] 线上版本判定：源站 md5 两路全对（不靠响应头/时间戳/表面特征）
- [ ] curl healthz 返回 200
- [ ] curl 首页 size 与预期一致
- [ ] 真浏览器 HUD 显示信令在线
- [ ] 真浏览器控制台零报错
- [ ] 功能冒烟通过（如合成、P2P）
- [ ] Cloudflare HTTP/3 已关（响应头无 `alt-svc: h3`）
- [ ] Cloudflare Cache Rule 已配
- [ ] 回滚备胎路径已记录，且回滚后取 md5 确认回到目标版本
