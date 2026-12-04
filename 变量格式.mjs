/* ============================================================
   变量格式.mjs · 把「教 AI 写酒馆标签」的条目改成「教它调工具」
   ------------------------------------------------------------
   **用户报的：「宝可梦-战斗MVU12.5：ai 回复还是没变量。」**

   查下来是这样 —— 五张有变量的卡（baokemeng / 道渊 / 命定之诗 /
   租借男友 / 龙族），每张都有 1~4 条**每轮注入**的条目在教 AI 输出：

       <UpdateVariable>
       <JSONPatch>[ { op: replace, path: /x, value: 1 } ]</JSONPatch>
       </UpdateVariable>

   而 **ElecKoi 不解析这些标签**。写了等于没写：变量不会变，
   界面读到的还是旧值 —— 表现就是「AI 回复了，但变量没动」。

   卡里其实已经有一条【ElecKoi·变量更新方式】在说「本条覆盖上文」……
   但它是 1051 个字，对面是 3 万多个字的详细格式说明 + 例子。
   **讲不过的。** 而且「覆盖上文」这种话本来就靠不住。

   ------------------------------------------------------------------

   **为什么是「改」不是「删」：**

   那些条目里**真正值钱的是规则**，不是格式：

     · 道渊：「遭遇冷却必须每回合减 1，触发遭遇则重置为 15」
     · 道渊：「绝色榜每回合必须变动两个条目」
     · 道渊：开局必须把姓名/境界/灵根…全部注入（初始化，不是增量）
     · 宝可梦：「数值跨过阶段阈值时更新对应阶段」

   这些**一个字都不能丢**。所以这里只动「提交方式」那一层。

   而好消息是：**那两样东西的形状本来就一样。**
   JSON Patch 的 op / path / value 就是 ElecKoi 要的 operations ——
   只用换「怎么交」，不用换「交什么」。

   ------------------------------------------------------------------

   **两条规矩：**

   ① **只对「有变量的卡」动手。** 没变量的卡（纯正则做状态栏的，
      比如 宝可梦-战斗10.0）不去碰：它那条教标签的条目虽然也是死的，
      但改了也没好处 —— 而「一直正常跑着的东西不要动」这条规矩比它重要。

   ② **只管每轮注入（trigger_mode === 'always'）的条目。**
      按需读到的条目就算格式是旧的，也不会每轮干扰；动它就多一份风险。

   **那条「必须用工具」的协议条目不在这里管** —— 它的正文由
   修卡.mjs 的 变量更新协议() 生成，而且会**整体覆盖**，
   在这里改等于白改（踩过）。要改那段话去 修卡.mjs 里改。
   ============================================================ */

/* ============================================================
   **替换文案要短、要像记号，不要像句子。**
   ------------------------------------------------------------
   第一版写成了一整句话，结果插进列表里就成了怪句子，比如
   「禁止：把某某说明写在 content 里」—— 意思变了。
   换成〖…〗这种短记号，插在哪都读得通，也不会被当成正文命令。
   ============================================================ */
var 改法 = [
  [new RegExp('<\\/UpdateVariable>', 'g'), '〖/变量更新〗'],
  [new RegExp('<UpdateVariable>', 'g'), '〖变量更新：调工具 eleckoi_apply_variable_patch〗'],
  [new RegExp('<\\/JSONPatch>', 'g'), '〖/operations〗'],
  [new RegExp('<JSONPatch>', 'g'), '〖operations〗'],
  [new RegExp('<\\/JsonPatch>', 'g'), '〖/operations〗'],
  [new RegExp('<JsonPatch>', 'g'), '〖operations〗'],
  [new RegExp('<\\/Analysis>', 'g'), '〖/想〗'],
  [new RegExp('<Analysis>', 'gi'), '〖先想清楚，不上屏〗'],
  [new RegExp('json_patch', 'gi'), 'operations'],
]

/* 这张条目是不是在教那个用不了的格式 */
function 在教标签(文) {
  var c = String(文 || '')
  if (!c) return false
  /* **那条「必须用工具」的解药别动它。**
     注意两边都要挡：标记写在**标题**里，不在正文里 ——
     只看正文的话它自己会被当成「在教标签」改一遍（踩过）。 */
  if (/变量更新必须用工具|不解析/.test(c)) return false
  if (/<UpdateVariable|<JSONPatch|<JsonPatch/.test(c)) return true
  /* 光提 json_patch 不算 —— 得看得见 op/path 的例子才算真在教 */
  return /json_patch/i.test(c) && /\"op\"\s*:|op:\s*(replace|delta|insert|remove)/.test(c)
}

export function 改变量格式(卡) {
  var 果 = { 有变量: false, 改了: [], 没动: [] }
  try {
    var vc = typeof 卡.variable_config === 'string' ? JSON.parse(卡.variable_config) : 卡.variable_config
    果.有变量 = !!(vc && Array.isArray(vc.variables) && vc.variables.length)
  } catch (e) {}
  /* **没变量的卡一律不碰。** 理由见文件头。 */
  if (!果.有变量) return 果
  var lib = null
  try { lib = typeof 卡.setting_library === 'string' ? JSON.parse(卡.setting_library) : 卡.setting_library } catch (e) { return 果 }
  if (!lib || !Array.isArray(lib.versions)) return 果

  for (var vi = 0; vi < lib.versions.length; vi += 1) {
    var 条 = lib.versions[vi].entries || []
    for (var ei = 0; ei < 条.length; ei += 1) {
      var e = 条[ei]
      if (!e || e.enabled === false) continue
      if (e.trigger_mode !== 'always') continue
      /* 标题也算判据 —— 有一张卡的标记只写在标题里 */
      if (!在教标签(String(e.title || '') + String.fromCharCode(10) + String(e.content))) continue
      var 原 = String(e.content)
      var 新 = 原
      for (var k = 0; k < 改法.length; k += 1) 新 = 新.replace(改法[k][0], 改法[k][1])
      if (新 === 原) { 果.没动.push(String(e.title || '')); continue }
      e.content = 新
      e.updated_at = new Date().toISOString()
      果.改了.push(String(e.title || '') + '（' + 原.length + '→' + 新.length + ' 字）')
    }
  }
  if (果.改了.length) 卡.setting_library = JSON.stringify(lib)
  return 果
}
