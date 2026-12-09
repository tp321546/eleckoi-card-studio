/* 制作流程的顺序与编辑器归属。工作台皮肤 appearance 不等于第五步。 */
var 制作流程 = (function () {
  'use strict';
  var ids = Object.freeze(['create', 'setting', 'rules', 'story', 'appearance', 'delivery']);
  var names = Object.freeze(['创建作品', '人物与世界', '规则与玩法', '剧情与开场', '界面与素材', '试玩与交付']);
  var owners = Object.create(null);
  function 登记(名称, 步骤) {
    名称.split(' ').forEach(function (mode) {
      owners[mode] = Object.freeze({种类: 步骤 === null ? '辅助' : '步骤', 步骤: 步骤});
    });
  }
  登记('project', 'create');
  登记('author', 'setting');
  登记('vars code regex scripts battle trpg daily world', 'rules');
  登记('openings story timeline', 'story');
  登记('apps tplmake', 'appearance');
  登记('preview eleckoi', 'delivery');
  登记('guide make notes appearance', null);
  Object.freeze(owners);

  function 相邻(id, d) {
    if (typeof id !== 'string' || (d !== 1 && d !== -1)) return null;
    var index = ids.indexOf(id);
    if (index === -1) return null;
    var target = index + d;
    return target < 0 || target >= ids.length ? null : ids[target];
  }
  return Object.freeze({
    步骤: function () {
      return ids.map(function (id, i) { return {id: id, 名称: names[i]}; });
    },
    归属: function (mode) {
      if (typeof mode !== 'string' || !Object.prototype.hasOwnProperty.call(owners, mode)) return null;
      var item = owners[mode];
      return {种类: item.种类, 步骤: item.步骤};
    },
    相邻: 相邻,
    允许顺序: function (from, to) {
      return typeof to === 'string' && (相邻(from, -1) === to || 相邻(from, 1) === to);
    }
  });
}());
