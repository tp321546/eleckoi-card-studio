/* 统一节点补全判据。只生成计划，不修改导图或设定库。 */
var 导图词条计划 = (function () {
  function 值(x) { return x == null ? '' : String(x).trim(); }
  function 匹配(ref, 索引) {
    var keys = typeof ref === 'string' ? [ref] :
      (ref && typeof ref === 'object' ? [ref.标题, ref.title, ref.id, ref.short] : []);
    var 命中 = new Set();
    keys.map(值).forEach(function (key) {
      (索引.get(key) || []).forEach(function (e) { 命中.add(e); });
    });
    return Array.from(命中);
  }
  function 生成(nodes, entries, normalize) {
    var 索引 = new Map(), ID = new Map(), 标题 = new Map();
    function 收录(表, 键, 条) {
      if (!键) return;
      if (!表.has(键)) 表.set(键, new Set());
      表.get(键).add(条);
    }
    (Array.isArray(entries) ? entries : []).forEach(function (e) {
      if (!e || typeof e !== 'object') return;
      [e.title, e.id, e.short].forEach(function (key) { 收录(索引, 值(key), e); });
      收录(ID, 值(e.id), e);
      收录(标题, e.title, e);
    });
    return (Array.isArray(nodes) ? nodes : []).filter(Boolean).map(function (n) {
      var found = null, ambiguous = false;
      (Array.isArray(n.关联词条) ? n.关联词条 : []).forEach(function (ref) {
        var matches = 匹配(ref, 索引);
        if (matches.length === 1 && !found) found = matches[0];
        if (matches.length > 1) ambiguous = true;
      });
      function result(type, entry, message) { return {节点:n, 类型:type, 词条:entry || null, 说明:message}; }
      if (found) return result('保留', found, '已有有效关联');
      var 旧匹配 = ID.get(值(n.匹配词条));
      if (旧匹配 && 旧匹配.size === 1) return result('保留', Array.from(旧匹配)[0], '已有词条匹配');
      if (旧匹配 && 旧匹配.size > 1) ambiguous = true;
      if (ambiguous) return result('阻止', null, '已有引用对应多个词条，请先明确关联');
      var name = 值(n.标题);
      if (typeof normalize === 'function') name = 值(normalize(name));
      if (!name) return result('阻止', null, '请先填写节点标题');
      var matches = Array.from(标题.get(name) || []);
      if (matches.length > 1) return result('阻止', null, '存在多个同名词条，请先明确关联');
      if (matches.length === 1) return result('关联', matches[0], '复用已有同名词条');
      return result('新建', null, '缺少对应词条，需要补骨架');
    });
  }
  return {生成:生成};
})();
