(function () {
  "use strict";
  const 比较符 = ["=", "!=", ">=", ">", "<=", "<"];
  const 类型集 = ["number", "boolean", "string"];
  const 造 = (标签, 文本) => {
    const 节点 = document.createElement(标签);
    if (文本 !== undefined) 节点.textContent = 文本;
    return 节点;
  };
  const 选项 = (值, 文本) => {
    const 节点 = 造("option", 文本);
    节点.value = 值;
    return 节点;
  };
  const 字段 = (文本, 控件) => {
    const 标签 = 造("label");
    标签.append(造("span", 文本), 控件);
    return 标签;
  };
  window.绘制背景条件 = function (容器, 条目) {
    const 已加载源 = typeof VARS !== "undefined" && VARS ? VARS.variables : null;
    const 故事表 = window.STORY && STORY.变量表;
    const 旧源 = Array.isArray(故事表) ? 故事表 : 故事表 && 故事表.variables;
    const 源 = 已加载源 != null ? 已加载源 : 旧源;
    const 原始列表 = Array.isArray(源) ? 源 : Object.values(源 || {});
    const 候选 = [];
    原始列表.forEach(v => {
      if (v && v.enabled !== false && typeof v.title === "string" && v.title.trim() &&
          类型集.includes(v.type)) {
        候选.push({ ...v, title: v.title.trim() });
      }
    });
    const 计数 = new Map();
    候选.forEach(v => 计数.set(v.title, (计数.get(v.title) || 0) + 1));
    const 变量表 = 候选.filter(v => 计数.get(v.title) === 1);
    const 找变量 = 标题 => 变量表.find(v => v.title === 标题);
    const 行类型 = 行 => {
      const v = 找变量(行.变量);
      if (v) return v.type;
      return typeof 行.值 === "number" ? "number" :
        typeof 行.值 === "boolean" ? "boolean" : "string";
    };
    const 可用比较 = 类型 => 类型 === "number" ? 比较符 : 比较符.slice(0, 2);
    const 是简单 = 条件 => 条件 == null || (Array.isArray(条件) && 条件.every(行 =>
      行 && typeof 行 === "object" && !Array.isArray(行) &&
      typeof 行.变量 === "string" && 比较符.includes(行.比较) &&
      Object.prototype.hasOwnProperty.call(行, "值")
    ));
    容器.textContent = "";
    const 根 = 造("section");
    容器.append(根);
    function 画() {
      根.textContent = "";
      根.append(造("h3", "背景条件"));
      const 条件 = 条目.条件;
      if (!是简单(条件)) {
        根.append(造("p", "已有复杂条件，当前原样保留："));
        const 摘要 = 造("pre");
        try { 摘要.textContent = JSON.stringify(条件, null, 2) ?? String(条件); }
        catch (_) { 摘要.textContent = String(条件); }
        const 替换 = 造("button", "替换为简单条件");
        替换.type = "button";
        替换.addEventListener("click", () => {
          if (window.confirm("替换将清空现有复杂条件，确定继续吗？")) {
            条目.条件 = [];
            画();
          }
        });
        根.append(摘要, 替换);
        return;
      }
      const 行组 = Array.isArray(条件) ? 条件 : [];
      if (!行组.length) 根.append(造("p", "无条件"));
      行组.forEach((行, 序号) => {
        if (序号) 根.append(造("div", "并且"));
        const 容器行 = 造("div");
        const 变量选择 = 造("select");
        if (!找变量(行.变量)) {
          const 旧 = 选项(行.变量, 行.变量 + "（未启用）");
          旧.disabled = true;
          变量选择.append(旧);
        }
        变量表.forEach(v => 变量选择.append(选项(v.title, v.title)));
        变量选择.value = 行.变量;
        变量选择.addEventListener("change", () => {
          const v = 找变量(变量选择.value);
          if (!v) return;
          const 旧类型 = 行类型(行);
          行.变量 = v.title;
          if (旧类型 !== v.type) {
            行.值 = v.type === "number" ? 0 : v.type === "boolean" ? false : "";
            行.比较 = "=";
          } else if (!可用比较(v.type).includes(行.比较)) 行.比较 = "=";
          画();
        });
        const 比较选择 = 造("select"), 类型 = 行类型(行), 可选 = 可用比较(类型);
        if (!可选.includes(行.比较)) {
          const 旧 = 选项(行.比较, 行.比较 + "（旧值）");
          旧.disabled = true;
          比较选择.append(旧);
        }
        可选.forEach(v => 比较选择.append(选项(v, v)));
        比较选择.value = 行.比较;
        比较选择.addEventListener("change", () => {
          if (可用比较(行类型(行)).includes(比较选择.value)) 行.比较 = 比较选择.value;
        });
        let 值控件;
        if (类型 === "number") {
          值控件 = 造("input");
          值控件.type = "number";
          值控件.step = "any";
          值控件.required = true;
          值控件.value = 行.值 == null ? "" : String(行.值);
          值控件.addEventListener("input", () => {
            const 数 = 值控件.valueAsNumber;
            if (值控件.value.trim() === "" || !Number.isFinite(数)) {
              值控件.setCustomValidity("请输入有效数值，不能为空或 NaN");
              return;
            }
            值控件.setCustomValidity("");
            行.值 = 数;
          });
        } else if (类型 === "boolean") {
          值控件 = 造("select");
          if (typeof 行.值 !== "boolean") {
            const 旧 = 选项("__旧值__", "旧值：" + String(行.值));
            旧.disabled = true;
            值控件.append(旧);
          }
          值控件.append(选项("true", "true"), 选项("false", "false"));
          值控件.value = typeof 行.值 === "boolean" ? String(行.值) : "__旧值__";
          值控件.addEventListener("change", () => { 行.值 = 值控件.value === "true"; });
        } else {
          值控件 = 造("input");
          值控件.type = "text";
          值控件.required = true;
          值控件.value = 行.值 == null ? "" : String(行.值);
          值控件.addEventListener("input", () => { 行.值 = 值控件.value; });
        }
        const 删除 = 造("button", "删除");
        删除.type = "button";
        删除.addEventListener("click", () => { 行组.splice(序号, 1); 画(); });
        容器行.append(字段("变量", 变量选择), 字段("比较", 比较选择), 字段("值", 值控件), 删除);
        根.append(容器行);
      });
      const 添加 = 造("button", "添加条件");
      添加.type = "button";
      添加.disabled = !变量表.length;
      添加.addEventListener("click", () => {
        if (!变量表.length) return;
        const v = 变量表[0];
        if (!Array.isArray(条目.条件)) 条目.条件 = [];
        条目.条件.push({ 变量: v.title, 比较: "=", 值: v.type === "number" ? 0 : v.type === "boolean" ? false : "" });
        画();
      });
      根.append(添加);
      if (!变量表.length) 根.append(造("p", "没有已启用的注册变量，不能新增条件。"));
    }
    画();
  };
})();
