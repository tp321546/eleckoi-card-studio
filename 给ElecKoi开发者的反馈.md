# 给 ElecKoi 开发者的反馈 —— 把酒馆卡转成 ElecKoi 卡时遇到的事

## 这份东西是怎么来的

我做了一个「酒馆卡 → ElecKoi 卡」的转换工具，把 13 张社区里的酒馆卡
（都是重前端卡：手机界面、状态栏、抽卡机…）转成 `eleckoi.character-card`。

**下面每一条都是真跑出来的**，不是读文档猜的。凡是从你源码里读到的，
我都标了**【源码】**并附上文件/函数名；凡是我们实测到的，标【实测】。

按「修了收益最大」排。

---

# 2026-10-14 晚 · 这一轮新查到的（前面 18 条里没有的）

> 下面 5 条**都是新查出来的** —— ① 更正第 7 条，② 补第 9 条，③ 更正第 10 条。
> 全部从 asar 里的 `out/renderer/assets/index-*.js` 逐行读出来的，不是猜的。

---

## ① 富消息**其实可以拿到作者 API** —— 只差一行 meta（**更正第 7 条**）

**【源码】**每一条富消息，父窗口都会先读一遍 HTML 头里的声明，再决定走哪条路：

```js
function RichMessageFrame(props) {
  const d = readAuthorDocumentDeclaration(props.document.source)
  if (d.kind === "unsupported") return <div className="rich-message-error">互动消息加载失败：{d.error}</div>
  if (d.kind === "native")      return <NativeMessageFrame {...props} />
  return <SharedMessageFrame {...props} />
}
```

而那个 `declaration()` 只认头里这一行：

```html
<meta name="eleckoi-author-api" content="0.1.0">
```

**走 native 那条就有完整作者 API。** 证据：

```js
// NativeMessageFrame 的 onLoad 里
release.current = runtime.mountDocument(target, message.conversationId, message.id)
complete(target.ElecKoi)      // ← 这一句就是把 api 交给页面
```

`runtime.mountDocument` 把 SDK 挂进那个 iframe，页面里的 `ElecKoiReady`
就 resolve 成 `window.ElecKoi` —— 跟我们平时写应用前端拿到的是同一个东西。

**所以第 7 条要更正。** 我之前写的是「富消息 iframe 拿不到作者 API」，
**那一句只对「没声明 meta」的卡成立。** 准确的说法是：

> **富消息这条路默认不给 API，但卡片可以自己声明要。**

**【建议】这条最值钱：把 native 这条路对所有人打开。**

现在走 native 需要「原生作者插件」，没启用的话是一句错误框：

```js
if (!runtime) return <div className="rich-message-error">原生作者插件未启用</div>
```

**如果那个插件默认是关着的、或者要单独装 —— 能不能默认开？**
开了之后，**所有重前端卡一行 HTML 都不用改**就有变量读写、有事件、有发消息。
不用等卡作者改、也不用第三方去写兼容层替客户端补。

**⚠ 顺带一个坑，建议写进文档：native 那条路不注入那排自动库。**

`buildSharedFrontendDocument` 会插 importmap 和 jquery / vue / pixi / lodash …
`buildAuthorDocumentSource` **只插 bootstrap，不插库**。
所以一张靠「自动注入的 jQuery」跑起来的卡，加上那行 meta 之后

**这一句我三重查过，你们可以复核：**

1. 整个 renderer bundle（`out/renderer/assets/index-*.js`，4.9MB）里
   `BROWSER_LIBRARY_SCRIPTS` **只出现 1 次** —— 就在 `buildSharedFrontendDocument` 里。
2. author SDK 的 `installElecKoiAuthorApi(global, adapter)`
   **只挂 `global.ElecKoi`**，没有任何 `createElement("script")` / `appendChild`（0 处）。
3. 包里那个 `authorRuntimeLibraries.js`（带 jQuery / Vue / Pixi… 的那个，
   还配了 `prepareAuthorRuntimeLibraries()`）**在 renderer 里 0 处引用** ——
   这个 build 里是死代码。

所以 native 那条路的库，**得卡片自己带**。
**会白屏**（`$ is not defined`）——**加了反而坏**。
这一点不写清楚，卡作者会踩。

---

## ② `overflow:hidden` 和「初始高度 1px」**是你们自己加的**（补第 9 条）

**【源码】**两条路在 `rich` 模式下都会往 head 前面插同一段样式：

```js
if (rich) {
  style.textContent = "html,body{margin:0;padding:0;min-width:0;background:transparent;overflow:hidden}"
                      + "body{overflow-wrap:anywhere}img,video,canvas{max-width:100%}"
}
```

而高度是这么量的：

```js
send('eleckoi:rich-height', { height: Math.max(1, Math.ceil(document.body?.scrollHeight || 0)) })
```

**这两句放在一起就说不通了。** `overflow:hidden` 正是让 `scrollHeight`
失去意义的那个属性 —— 加上它之后，`scrollHeight` 量到的是
「body 盒子被撑到多少」，不是「内容到底有多高」。

**建议**：二选一。

- **量高度别再只信 `scrollHeight`**（第 9 条给的那条兜底就够：
  `max(body.scrollHeight, documentElement.scrollHeight, body.getBoundingClientRect().height)`），**或者**
- **别加那句 `overflow:hidden`**，让 iframe 自己的滚动条去处理溢出。

两个一起用，等于先把信号掐掉，然后再去问它。

初始高度那句也在这儿（第 9 条补充实测 ② 提过，这是原文）：

```js
const minimumHeight = 1
const [height, setHeight] = useState(minimumHeight)
```

---

## ③ 高度会**必然振荡** —— 不是「可能卡在 1px」（**更正第 10 条**）

**【源码】**父窗口那个观察器，数的是「**宽度**变了没有」：

```js
const observer = new ResizeObserver(() => {
  if (width === frame.clientWidth) return
  width = frame.clientWidth
  setHeight(minimumHeight)          // ← 打回 1px
})
observer.observe(frame)
```

**问题是：iframe 一长高，就会让消息列表出现纵向滚动条；
滚动条一出现，容器宽度就少十几像素。** 于是每次长高都触发一次重置：

```
① 卡片按内容报高 H  →  iframe 变成 H
② 消息列表内容变高  →  出现纵向滚动条
③ 容器宽度 -15px    →  iframe.clientWidth 变了
④ 观察器            →  setHeight(1)，打回 1px
⑤ 卡片发现被打回    →  重新报高  →  回到 ①
```

**【实测】**我照你们的源码复刻了一个宿主（含上面那条观察器），跑真卡：

```
高度序列 = [2184,1200,1512,1008,1344,1056,1200,1512,1800,2040,984,1224,…]
984 ↔ 2232 来回跳，40 秒收到 774 条高度消息
```

**停在 984 还是 2232 完全看运气。** 玩家看到的「界面被拉长 / 忽长忽短」就是这个。
而且它**不是某张卡的问题** —— 只要卡片会报高度、只要消息列表会出滚动条，
任何卡都会掉进这个循环。

**建议**

- 那个观察器**别在宽度变化时把高度打回 1**，改成保留上一个有效值；
  或者只重算跟宽度有关的东西，**不要碰高度**。
- 一定要重置的话，**重置完主动向子帧要一次高度**（第 10 条已经说过）。
- **滚动条那件事也要处理**：给消息列表加 `scrollbar-gutter: stable`，
  或者判断宽度变化时把滚动条宽度算进去 ——
  否则「长高 → 宽度变 → 重置」这个循环**永远在**。

---

## ④ meta 写错一个字符 → **整条消息变成错误框**

**【源码】**版本号是**全等比较**：

```js
if (version2 !== AUTHOR_API_VERSION) return {
  kind: "unsupported",
  error: `不支持的原生作者 SDK 版本：${version2 ?? "(未填写)"}`
}
```

所以：

| 卡里写的 | 结果 |
|---|---|
| `content="0.1.0"` | ✅ 走 native，拿得到 API |
| `content="0.1"` / `content="1.0"` / 忘写 content | ❌ **整条消息**变成「互动消息加载失败：不支持的原生作者 SDK 版本：…」|

**这和第 2 条（一个图挂了 → 整块界面没）、第 4 条（一个 flag 写错 → 整张卡导不进去）
是同一个形状：一个字符的错，代价是整条消息。**

**建议**

- 版本号**只比较主次版本**（`0.1.0` 和 `0.1.7` 都算 0.1）—— 小的修订不该让旧卡全灭。
- 实在要全等，**错误文案里把「该写什么」写出来**。
  现在只说「不支持 0.1」，作者不知道该改成什么。

---

## ⑤ 两条路的「资源加载失败」**冒号不一样**（小事，但会让日志对不上）

**【源码】**

```
Native：  `资源加载失败：${…}`      ← 全角冒号
Shared：  '资源加载失败: ' + …      ← 半角冒号 + 空格
```

我在自己的兼容层里拦这条消息（按前缀匹配）的时候，两个写法都得写。
**建议统一成一个**；顺便建议给这类消息加一个 `kind` 字段，
别让人去正则匹配人话（第 11 条也是这个意思）。

---

# 2026-10-14 深夜 · 又一条（这条最要命）

## ⑥ 导入**酒馆卡**会静默关掉「前端美化」—— 而且界面上没有开关能打开它

**【源码】**这条是完整的因果链，每一环都能复核。

**第一环**：`frontend_beauty_enabled` 的缺省值是 **false**：

```js
// dsh-product-data/src/domain/characterTransfer/characterCardFormats.ts
function boolean(value, fallback = false) {
  return typeof value === 'boolean' ? value : fallback
}
function portableCharacter(value) {
  return {
    ...
    frontendBeautyEnabled: boolean(value.frontend_beauty_enabled),   // ← 缺省 false
  }
}
```

**第二环**：导入**酒馆卡**那条路**根本没传这个字段**：

```js
// convertSillyTavernCard
character: portableCharacter({
  name,
  profile_like: cleanString(data.creator_notes),
  opening: openings[0] ?? '',
  show_opening: openings.length > 0
  //  ← 没有 frontend_beauty_enabled
}),
```

**第三环**：于是每一张导入的酒馆卡，`frontendBeautyEnabled` 都是 **0**。

**第四环**：**界面上没有开关能改它。** 我把整个 asar（7 万个文件）翻了一遍，
`frontendBeautyEnabled` 只出现在**存储层和导入层** ——
渲染器（`out/renderer/assets/index-*.js`）里**一次都没有**；
也搜不到「美化」「前端美化」这类标签。
所以作者一旦导错格式，**就没救了**，只能删掉重建。

**【实测】**这台机器上的 `eleckoi-common.sqlite3`：

```
 角色                           beauty  怎么来的
 《道渊》v5.4.2                   1    导入的是 ElecKoi 格式（我们转过的）
 宝可梦-战斗10.0                  1    同上
 租借男友                        1    同上
 ……（1~11 全都是 1）
 《异世界重生录》[重制版]（第二次导入）      0    ← 导入的是**酒馆原版**
 《异世界重生录2》[新世纪]（第二次导入）     0    ← 同上
 无限人生（ui特别厉害）（第二次导入）       0    ← 同上
```

**作者报的现象**：

> 「我把最原始的版本导入进去，以前是能显示的，但现在却完全没显示」
> 「后面这三张页看不到 ui」

**一一对上**：`beauty=0` 的三张，正好就是他说看不到 UI 的那三张。

**【建议】**

1. **酒馆卡导入时，`frontend_beauty_enabled` 默认给 `true`。**
   理由：酒馆卡里那些 `<gal>` / `<StatusPlaceHolderImpl/>` 之类的标记，
   本来的用途就是**要被替换成界面的**。默认关掉等于把卡废掉一半。
   现在这个默认值（`false`）会**静默地**让一整类卡失效。
2. **界面上给一个开关。** 哪怕只是角色详情页里一行「前端美化」的勾选框 ——
   现在作者导错了没有任何补救手段。
3. 如果这条是有意为之，**至少在导入结果里提示一句**：
   「这张卡没有开启前端美化，界面不会渲染」。

**【这条的形状】**和第 1 条（4 万字静默截断）、第 2 条（一个图挂了整块界面没）**完全一样**：
一个字段的缺省值，静默地把整张卡废掉，而且**没有任何地方告诉你**。

---

# 一级 · 静默失败

> **这一类最伤。** 它们不报错、不崩、界面上也看不出来 ——
> 作者只会发现「好像哪里不对」，然后查很久查不到。
> 前面几条我每条都花了半天到三天。

## 1. 一条设定超过 4 万字会被**悄悄切开**

**【源码】**（asar 里 `requestProjectionPlan` 那一段）

```js
settingInjections(context) …
  content: entry.content.slice(0, 40_000),
```

4 万字以外的部分**直接丢**，没有任何提示。

**【实测】**一张真卡的「角色描述」47,701 字 → 最后 **7,701 字从来没进过模型**。
同一张卡里还有一条 39,779 字的 —— **差 221 字**就也超了。
这种「差一点」的最危险：作者完全不可能知道。

**建议**

- 至少给作者一个提示（导入时 / 卡信息里 / 设定库页面的那条上），
  写清「这条 47,701 字，只有前 40,000 字会进模型」。
- 更好的做法：**分成多条**，或者让作者自己决定切哪儿。
- 如果是有意为之（控制上下文），那也该让这个数字**可配置** ——
  否则作者没法在「我就是要 5 万字的设定」和「别丢我的字」之间选。

## 2. 一个资源拉不到 → **整块界面变成错误框**

> **补充实测（手机端，2026-10-14）**：作者反馈「玩着玩着界面突然消失，
> 提示 `互动消息加载失败：资源加载失败: https://i.postimg.cc/…/xian-qi.png`」。
> 那张卡的界面里有 **545 个**外链图（头像、背景）。手机网络下随机一张失败，
> 整个界面就没了 —— 作者描述成「要反复切换退出才能完整正常」
> （重进一次，那几张图这次碰巧加载成功，界面就全了）。
>
> **这不是个例，是这一类卡的通病。** 我们最后只能在兼容层里把
> `eleckoi:frontend-error` 里「资源加载失败」那一类**拦下来不转发** ——
> **客户端本该自己分清「一张图挂了」和「界面崩了」。**

**【源码】**富消息的引导脚本里挂了一个 capture 阶段的监听：

```js
addEventListener('error', e => {
  if (e.target !== window && e.target?.tagName)
    report(new Error('资源加载失败: ' + (e.target.src || e.target.href || e.target.tagName)))
}, true)
```

父窗口一收到 `eleckoi:frontend-error`，就把**整个 iframe 换成**
`<div class="rich-message-error">互动消息加载失败：…</div>`。

**【实测】**作者卡里一个 CDN 字体挂了 → 玩家看到的是一整块「加载失败」，
而界面本身完全正常。**一个图标的代价是整张卡不能玩。**

**建议**

- 资源失败和**脚本抛错**分开：图片/字体/音频失败应该只是那一个元素消失，
  顶多角标提示，不该毁掉整块界面。
- `frontend-error` 加个级别（`fatal` / `warn`），只有 fatal 才换错误框。
- 错误框上给出**具体是谁失败了**（现在是「互动消息加载失败」这种笼统的话，
  作者拿到也没法查）。**带上 `e.target.src` 原样显示。**

## 3. 围栏外面写的东西**全部丢弃**，不报

**【源码】**如果替换文本的第一行是围栏，ElecKoi 只取围栏**里面**的内容，
围栏外的部分（包括围栏那一行本身）**静默丢掉**。
收尾围栏还必须**独占一行**（`closing.slice(闭长).trim()` 必须为空）。

**【实测】**我们的兼容层一开始写在围栏外面 —— 连续三轮「还是老样子」，
因为**它压根没进到 ElecKoi 的文档里**。
我改的高度兜底、错误捕获、读原文……一次都没生效过。

**建议**

- 围栏外有内容时**给个提示**（导入时或预览里）。这是「作者以为是 A、实际是 B」的典型。
- 或者宽松一点：围栏外的内容保留在文本里（当正文），而不是丢掉。

## 4. 一条正则的 flag 不合法 → **整张卡导不进去**，且不说清是哪条

**【源码】**

```js
function parseRegexPattern(pattern) {
  const trimmed = pattern.trim()
  if (trimmed.length >= 3 && trimmed.startsWith('/')) {
    const closing = trimmed.lastIndexOf('/')
    if (closing > 0) return { body: trimmed.slice(1, closing), flags: trimmed.slice(closing + 1) }
  }
  return { body: trimmed, flags: '' }
}
supportedFlags = new Set(['g', 'i', 'm', 's'])     // ← 只认这四个
```

而 `decodePortableRegexRules` 里会真的 `new RegExp` 一遍，失败就 `throw`：

```js
const validationMessage = validateRegexRule(rule)
if (validationMessage) throw new Error(`角色卡正则"…"无效：${validationMessage}`)
```

**问题**：这个 throw 一抛，**整张卡都导不进去**（一路上没人接），
而作者收到的信息可能只是一句笼统的话 —— 他得自己去找是哪条正则。

**另有一处**：`/a/b/c` 这种写法的处理是「最后一个斜杠之后都当 flags」——
`body` 会变成 `a/b`、`flags` 变成 `c`，然后因为 `c` 不在支持列表里而失败。
作者的本意几乎肯定是「正则里有个斜杠」。**报的错会指向错误的方向。**

**建议**

- **宽容一点**：不认识的 flag **忽略并警告**，不要抛。
  酒馆那边对未知 flag 是容忍的，卡从酒馆搬过来时会带上各种写法。
- 真要抛，也请**逐条跳过坏的、保留好的**，并明确报「第 N 条『名字』的正则无效」，
  而不是整张卡导入失败。

## 5. `{{…}}` 只有两个是宏，其余**原样发给玩家看**

**【源码】**`CHARACTER_CARD_MACRO_PATTERN` —— 只有 `{{user}}` 和 `{{char}}` 会被替换。

**【实测】**酒馆卡里常见 `{{random::…}}` / `{{pick::…}}` / `{{roll::…}}`，
这些在 ElecKoi 里是**字面量** —— 玩家会直接看到 `{{random::A::B}}`。
（我们在转换时把它们静态化处理掉了，但那本该是宿主的事。）

**建议**

- 认不出的 `{{…}}` 至少**高亮/报出来**（作者的卡里可能有一堆）。
- 或者实现 `random` / `pick` / `roll` 这几个最简单的 ——
  它们没有副作用，实现成本很低，但酒馆卡里出现率极高。

## 6. 富消息里**任何**脚本抛错 → 整块界面变错误框

**【实测】**界面里第三方的库（React、jQuery 插件）抛一个无关紧要的异常，
整块界面就没了。

**建议**：`window.onerror` 抓到的东西**不该等价于「界面没法显示」**。
界面已经渲染出来了，就不该因为一个异步异常把它整个撤掉。

---

# 二级 · 富消息 iframe 的能力缺口

## 7. 富消息 iframe **拿不到作者 API**

**【源码】**我把给富消息 iframe 的引导脚本整个 dump 出来看了 —— 2052 字符，只做三件事：

```js
window.ElecKoiFrontendContext = null
addEventListener('error', …上报…)
send('eleckoi:rich-height', …)
```

它**不提供** `window.ElecKoiReady`。那套作者 API 只出现在另一条路
（`buildAuthorDocumentSource`，应用前端 / 角色前端）。

**【实测】**这意味着**所有「重前端酒馆卡」在富消息这条路里都是瞎的**：
它们要读变量、要写变量、要发消息，一个都做不到。
（我做了一层兼容层来模拟，但那是在替客户端的缺失买单。）

**建议**：把 `ElecKoiReady` 也给富消息 iframe。
**这件事的收益是最大的一个 —— 一次改动，所有重前端卡全部能用。**

> **⚠ 这一条被 2026-10-14 晚的 ① 更正了。**
>
> 准确的说法是：**富消息默认不给 API，但卡片自己在 HTML 头里声明一行
> `<meta name="eleckoi-author-api" content="0.1.0">`，父窗口就会把它交给
> `NativeMessageFrame`，那条路是**有**完整作者 API 的（`runtime.mountDocument`）。
>
> 所以「给富消息加 API」这件事**你们已经做好了** —— 缺的只是「默认打开那个原生作者插件」。
> 详见上面「2026-10-14 晚」第 ① 条。

## 8. 富消息**没有「发消息」通道**

**【源码】**`postMessage` 只认两种类型：`eleckoi:rich-height` / `eleckoi:frontend-error`。

**【实测】**重前端卡的核心玩法就是「点一下按钮，替我说话」：

```js
triggerSlash('/send ' + 那句话 + '|/trigger')
```

在富消息里这个**注定做不到**。我们最后只能降级成「复制到剪贴板，请自行粘贴」——
玩家体验差很多，而且**永远等不到 AI 回复**。

**建议**：加一个 `eleckoi:send-message`（带上文本），父窗口负责塞进输入框或直接发送。
这是重前端卡最常见的一个需求。

## 9. 高度只量 `document.body.scrollHeight`

**【源码/实测】**你那边是：

```js
send('eleckoi:rich-height', { height: document.body.scrollHeight })
```

**问题**：卡常把界面放在 `position: fixed / absolute` 容器里（脱离文档流），
或者 `html,body{overflow:hidden;height:100%}` —— 两种情况 `body.scrollHeight` 都≈0，
界面就被压成一条线。

**【实测】**有一张卡的界面，我查了三天。

**建议**

- 再给一条兜底：`max(body.scrollHeight, documentElement.scrollHeight, body.getBoundingClientRect().height)`。
- 或者干脆在**父窗口**也允许一个 `min-height`（按内容设）。
- 界面高度如果是 0 或 1，明显是异常值 —— **别接受它**，保留上一个有效高度。

> **补充实测（2026-10-14）**：这一条比文档里写的更严重。
>
> **① 高度有两个上报者，而且在抢。**
> 引导脚本自己报一次（量 `body.scrollHeight`），卡片里的兼容层又报一次，
> 两个数不一样时父窗口就在两个值之间来回跳 —— 每次都触发重排 → 观察器再触发，
> **永远停不下来**。实测父窗口收到的是「1, 150, 1, 150…」，界面上就是黑屏。
>
> 建议：**给富消息一个「谁说了算」的约定**（比如父窗口只认最后一条，
> 或者干脆只认一个来源），或者至少在文档里写清「卡片自己的报数会覆盖引导脚本的」。
>
> **② 初始高度是 1px，而且没有「一直没收到高度」的兜底。**
> 父窗口把 iframe 设成 1px，卡片里量的视口高就是 1。
> 我们那边有个判断「内容比视口高就长」，在视口=1 的时候**永远成立** ——
> 它把当时量到的值（界面还没渲染，只有 104px）当目标报了上去，
> 玩家看到的就是**一条黑线**。
>
> 建议：父窗口给一个**初始的像样高度**（比如视口的一半），
> 比 1px 安全得多；或者第一次报数小得离谱（< 200px）时先忽略，
> 等卡片自己再报一次。
>
> **③ 收下了 / 丢掉了，外边看不出来。**
> 我们最后只能自己在卡片里记一个「量高度的日志」
>（每次为什么出声、为什么不出声）才查清楚。
> **如果 `rich-height` 被丢弃（channel 不匹配、值不合法）时能有个计数或回调，
> 这类问题一次就能定位。**
> **补（2026-10-14 晚 ②）**：`overflow:hidden` 那句**是你们自己加的** —— 见上面第 ② 条。


## 10. 父窗口一改宽度，高度就被**重置成 1**

**【源码】**父窗口的 ResizeObserver 在宽度变化时把高度重置为 1，等新的 height 消息。

**问题**：如果子帧这一刻没有内容变化，就不会再发消息 ——
**高度永远停在 1，界面没了**。
（窗口缩放、切分屏、开侧边栏都能触发。）

**建议**：重置之后**主动向子帧要一次高度**（或者保留旧值直到收到新值）。
> **补（2026-10-14 晚 ③）**：这一条不是「可能卡住」，是**必然振荡** —— 长高就会出滚动条，出滚动条宽度就变，宽度一变就打回 1px。见上面第 ③ 条。


## 11. 错误框没有细节、没有重试

**【实测】**`<div class="rich-message-error">互动消息加载失败：{一句笼统的话}</div>`

**建议**

- 原始错误（堆栈 / 失败的 URL）**原样显示**，哪怕是折叠的。
- 一个「重试」按钮（重新挂载这一条）。
- 一个「复制错误」——作者要能把它贴出来求助。

---

# 三级 · 变量与协议（影响面最大的一块）

## 12. 不认酒馆的 MVU 变量协议 —— **所有 MVU 卡的变量更新全部失效**

**【源码】**在 @eleckoi 全源码里搜 `UpdateVariable`：**零命中**。

酒馆卡的变量是这么更新的（教 AI 输出一段，再由引擎解析）：

```
<UpdateVariable>
<JSONPatch>[{"op":"replace","path":"/体力","value":82}]</JSONPatch>
</UpdateVariable>
```

**ElecKoi 里没有任何东西读它。**

**【实测】**现象是：**开场白的状态栏有值，一回复变量就再也不动了。**
玩家玩两张卡就发现「状态栏是假的」。

**建议**：这是酒馆卡生态里最核心的一个协议（MVU 是社区标准）。
支持它的收益比第 7 条还大 —— **一次改动，所有 MVU 卡全部复活。**

## 13. 不读 `tavern_helper.variables`

**【源码】**全源码零命中（我们在转换时要自己把它搬成 `variable_config`）。

**建议**：导入酒馆卡时顺手读一下这个字段。它里面是作者写好的变量定义，
格式非常规整，成本很低。

## 14. 富消息里变量只能「渲染时塞进 HTML」

**【源码/实测】**富消息没有 API（第 7 条），所以变量只能由父窗口在渲染时写进文档。
结果是：**界面拿到的是快照，不是活的** ——
变量变了界面不会自己刷新，得等下一次消息。

**建议**：配合第 7 条一起解决（有了 API 就能订阅变量变化）。

---

# 四级 · 正则与富消息判定

## 15. **逐条**判断「这条替换像不像完整 HTML」→ 几条拼一份文档会被切开

**【源码】**`richMessage.ts` 的 `decorateRichDisplayReplacement`：

```js
if (richReplacementStart.test(replacement)) return replacement
```

它是**逐条**看的。而酒馆卡常见写法是把一份 HTML 拆开：

```
第 1 条：<gal>  →  「开围栏 + 文档头」
第 2 条：中间占位 → 「一段信息栏 HTML」
第 3 条：</gal> →  「文档尾 + 收围栏」
```

逐条看的时候，**中间那条单独就像一个完整 HTML** → 被认成富消息、
打上标记，还被 `protectDecoratedReplacements` 保护起来 →
**整份文档从中间被切开**：前半段当代码显示、中间那条变 iframe、后半段又是代码。

**【实测】**《千恋万花》：修之前富消息只有 1445 字（就那条信息栏），修之后 8714 字（完整文档）。

**建议**：判定时**看上下文**（这一条前后有没有相关的），或者给作者一个显式标记
（我们最后就是靠加 `<!-- eleckoi:rich-replacement:start/end -->` 绕过去的 ——
那个标记的存在说明你已经留了口子，只是作者得自己发现）。

## 16. 先插入的文本，会被**后面的正则再扫一遍**

**【实测】**这个语义我觉得是设计如此，但它有一个很扎人的后果：

我们的兼容层代码里有 76 处 `||`（逻辑或），而作者的某条正则是「竖线 + 任意 + 竖线」
（本意是认 `|卧室|` 这种字段）—— 结果**把整块 HTML 替换进了 JS 中间**。

**建议**

- 文档里把这个顺序语义写清楚（我们花了很久才确认是这样）。
- 或者给规则一个「只看原始消息 / 也看已替换结果」的开关。

## 17. 围栏收尾必须独占一行，但**不报**

**【源码】**`closing.slice(闭长).trim()` 必须为空。

**【实测】**前面少一个空格、后面多一个句号，整块就没了 —— 静默。

**建议**：同第 3 条，至少给个提示。

---

# 五级 · 导入 / 工程性

## 18. 请求体大小分档后仍有一档偏小

**【实测】**一张 22.83 MB 的卡（base64 之后 30.44 MB）会被「请求过大」挡下。
整张卡是好的（标准 `eleckoi.character-card` v1，353 条设定）。

**建议**：错误信息里写清「当前上限是多少 / 你这是多少」，
并给一条出路（比如「压缩图片」或「只导入设定」）。

---

# 附 · 转换卡时反复踩到的共通问题（不全是 ElecKoi 的锅）

> 这一节不是提给你的，是**我们工具这边**的经验 ——
> 但里面几条其实指向同一种「宿主该不该宽容」的判断，写出来供参考。

| # | 现象 | 根子 | 谁的问题 |
|---|---|---|---|
| 1 | 外链一挂整块界面消失 | 错误处理太狠 | **ElecKoi**（第 2 条）|
| 2 | 界面被压成一条 | 高度协议太脆 | **ElecKoi**（第 9/10 条）|
| 3 | 按钮点了没反应 | 富消息没有发消息通道 | **ElecKoi**（第 8 条）|
| 4 | 状态栏开头有值、之后不动 | 不认 MVU 协议 | **ElecKoi**（第 12 条）|
| 5 | 几条正则拼的文档被切开 | 逐条判定没看上下文 | **ElecKoi**（第 15 条）|
| 6 | 改名成 `.md` 后一条都导不进 | 文件名里有换行，sanitize 没挡 | 我们 |
| 7 | 挡掉换行还是不行 | 文件名 330+ 字符，超 Windows 260 | 我们 |
| 8 | 变量数对不上（60 个只认出 3 个）| MVU 的 schema 有好几种写法 | 我们 |
| 9 | 内联外链时 `type="module"` 丢了 | 那个 bundle 用了 `import.meta.url` | 我们 |
| 10 | 内联之后中文字变问号 | `atob` 返回 Latin-1，要走 UTF-8 | 我们 |
| 11 | 界面识别不出来 | 作者把整个应用放在 `head` 里 | 我们（只取 body）|
| 12 | 检查工具自己报假警报 | 假警报比不查更坏 | 我们（已按「宁可漏不可误报」重做）|

**从这张表里能提炼出一条**：

> **凡是「作者以为是 A、实际是 B」的地方，都是宿主该出声的地方。**
>
> 上面 1~5 全是这种 —— 作者不可能知道为什么界面没了、为什么高度是 1、
> 为什么按钮没反应。**它们值得在客户端里有个地方说出来。**

---

# 一句话

**如果只能改一件事，我选「把 `ElecKoiReady` 也给富消息 iframe」（第 7 条）。**

它一次解决四五个问题：变量能读能写、能订阅变化、能发消息、
重前端卡不用再靠一层兼容层模拟。
第 12 条（认 MVU 协议）收益差不多大，但范围窄一些。

**如果只能改一件事里的「便宜的那一半」，我选第 9 条**
（高度兜底多算两个值，五行代码）—— 它是我查得最久的一个 bug，
而修起来最简单。

## 2026-11-26 · T-27 Windows 深数据目录下原生媒体加载失败

ElecKoi 0.3.6 / Electron 44.7.0。原始《宝可梦·枯叶市》图片卡在隔离数据根成功导入一次，宿主角色保存了方形图和封面媒体 URI，对应 PNG 均存在。真实 `dsh-app://app/` 渲染器在 291 / 293 字符的媒体路径下，卡库和卡片详情以首字占位。原生 `eleckoi-media://` 返回 HTTP 500，宿主报告 `net::ERR_FILE_NOT_FOUND`。同一角色数据库、相同媒体地址与图片字节移至 196 / 198 字符的路径后，卡库缩略图和详情原图均正常显示。建议检查原生媒体解析后到 Electron 文件读取的 Windows 长路径处理。本次仅对照这两组长度，尚无精确阈值结论。使用较短的用户数据目录可在本样本上恢复卡库图片。隔离复验与原始证据位于交接 ElecKoi 根目录下的 `01-文档/验证记录/有问题的/T27-PC原卡封面长路径-20261126.md`。
