/** Split generated HTML raw-text elements without interpreting JavaScript/CSS.
 * HTML raw-text termination (including script escaped/double-escaped states) is
 * used: a quoted JavaScript "</script>" still closes an HTML script element.
 * <style> is split only when it is anonymous (no id attribute) and its content
 * is non-empty: an id'd or empty style is a runtime host (the battle page writes
 * textContent into #bt-pkp-css), so it stays inline byte-for-byte.
 * No browser globals, dependencies, network, or filesystem side effects.
 */
import { 检查第一方脚本 } from './第一方脚本校验.mjs';
const SPACE = /[\t\n\f\r ]/;
function tagAt(s, start) {
  let i=start+1, end=false;if(s[i]==='/'){end=true;i++;}
  const match=/^[A-Za-z][A-Za-z0-9:-]*/.exec(s.slice(i));if(!match)return null;
  const name=match[0].toLowerCase();i+=match[0].length;const attrs=[];
  while(i<s.length){while(SPACE.test(s[i]||'')&&i<s.length)i++;if(s[i]==='>')return {start,to:i+1,name,end,attrs};if(s[i]==='/'&&s[i+1]==='>')return {start,to:i+2,name,end,attrs};
    const a=i;while(i<s.length&&!SPACE.test(s[i])&&!['/','>','='].includes(s[i]))i++;if(i===a){i++;continue;}const key=s.slice(a,i).toLowerCase();while(i<s.length&&SPACE.test(s[i]))i++;let value='';if(s[i]==='='){i++;while(i<s.length&&SPACE.test(s[i]))i++;if(s[i]==='"'||s[i]==="'"){const q=s[i++],v=i;while(i<s.length&&s[i]!==q)i++;value=s.slice(v,i);if(i<s.length)i++;}else{const v=i;while(i<s.length&&!SPACE.test(s[i])&&s[i]!=='>')i++;value=s.slice(v,i);}}attrs.push({key,value});
  }throw new Error('前端HTML标签未结束');
}
function boundary(s,i){return i>=s.length||SPACE.test(s[i])||s[i]==='/'||s[i]==='>';}
function rawEnd(s,from,name){let state='data';for(let i=from;i<s.length;i++){
  if(name==='script'){
    if(state==='data'&&s.startsWith('<!--',i)){state='escaped';i+=3;continue;}
    if(state!=='data'&&s.startsWith('-->',i)){state='data';i+=2;continue;}
    if(state==='escaped'&&s[i]==='<'&&s.slice(i+1,i+7).toLowerCase()==='script'&&boundary(s,i+7)){state='double';i+=6;continue;}
    if(state==='double'&&s.slice(i,i+8).toLowerCase()==='</script'&&boundary(s,i+8)){state='escaped';i+=7;continue;}
    if(state==='double')continue;
  }
  if(s[i]==='<'&&s[i+1]==='/'&&s.slice(i+2,i+2+name.length).toLowerCase()===name&&boundary(s,i+2+name.length)){const t=tagAt(s,i);if(t)return {start:i,to:t.to};}
}throw new Error(`前端HTML ${name} 元素未结束`);}
const JS_TYPES=new Set(['','module','text/javascript','application/javascript','text/ecmascript','application/ecmascript','application/x-javascript','text/jscript','text/livescript','text/x-javascript','text/x-ecmascript']);
function val(t,key){return t.attrs.find(a=>a.key===key)?.value;}
function insertAttr(open,attr){return open.replace(/(\/?\s*>)$/,`${attr}$1`);}
function* 读原文元素(s){
  for(let i=0;i<s.length;){if(s.startsWith('<!--',i)){const e=s.indexOf('-->',i+4);if(e<0)break;i=e+3;continue;}if(s[i]!=='<'){i++;continue;}if(s.startsWith('<!',i)||s.startsWith('<?',i)){const e=s.indexOf('>',i+2);i=e<0?s.length:e+1;continue;}const t=tagAt(s,i);if(!t){i++;continue;}i=t.to;if(t.end)continue;if(t.name==='plaintext')break;
    if(!['script','style','textarea','title','xmp','iframe','noembed','noframes'].includes(t.name))continue;
    const e=rawEnd(s,t.to,t.name);i=e.to;
    yield {t,e};
  }
}
function 第一方脚本(s,t,e,type){
  const 模板=val(t,'data-eleckoi-template-scope');
  if(模板===undefined||val(t,'src')!==undefined||!JS_TYPES.has(type))return null;
  return {正文:s.slice(t.to,e.start),模板,类型:type,行:s.slice(0,t.to).split('\n').length};
}
export function 校验内联模板(s){
  const 脚本们=[];
  for(const {t,e} of 读原文元素(s)){
    if(t.name!=='script')continue;
    const 项=第一方脚本(s,t,e,(val(t,'type')||'').trim().toLowerCase());
    if(项)脚本们.push(项);
  }
  检查第一方脚本(脚本们);
}
export function 拆分前端资源(html){
  if(typeof html!=='string'&&!Buffer.isBuffer(html))throw new TypeError('前端HTML须为string或Buffer');
  const s=Buffer.isBuffer(html)?html.toString('utf8'):html;if(Buffer.isBuffer(html)&&!Buffer.from(s).equals(html))throw new Error('前端HTML不是有效UTF-8');
  const edits=[],资源=[],脚本们=[];let scripts=0,styles=0;
  for(const {t,e} of 读原文元素(s)){
    if(t.name==='script'){
      const type=(val(t,'type')||'').trim().toLowerCase();
      if(t.attrs.some(a=>a.key==='data-eleckoi-recovery')||val(t,'src')!==undefined||!JS_TYPES.has(type))continue;
      const 检查项=第一方脚本(s,t,e,type);if(检查项)脚本们.push(检查项);
      const 名=`eleckoi-script-${String(++scripts).padStart(3,'0')}.js`;资源.push({名,据:Buffer.from(s.slice(t.to,e.start))});edits.push({a:t.start,b:e.to,text:insertAttr(s.slice(t.start,t.to),` src="${名}"`)+s.slice(e.start,e.to)});
    }else if(t.name==='style'){
      const type=(val(t,'type')||'').trim().toLowerCase();if(type&&type!=='text/css')continue;
      /* 只拆「匿名且内容非空」的 style（2026-11-10 · ELE-010 B1）。
         带 id 的 style 是**运行时宿主**：战斗页骨架里的
         `<style id="bt-pkp-css"></style>` 一开始是空的，页面脚本往它的
         `textContent` 里写样式（战斗页.js:4211 / 7932-7936）。把它转成
         `<link href="...">` 之后，运行时写进去的是 link 的文本子节点，
         浏览器不渲染，还会产出一个 0 字节 css —— 面板样式整块丢失。
         空内容 style 拆出去只会得到 0 字节文件，没有收益。
         这两类一律**保留内联原样**：不生成资源、不改写、不占编号。 */
      if(val(t,'id')!==undefined)continue;
      const 内容=s.slice(t.to,e.start);if(!内容.length)continue;
      const 名=`eleckoi-style-${String(++styles).padStart(3,'0')}.css`;资源.push({名,据:Buffer.from(内容)});const open=s.slice(t.start,t.to).replace(/^<style/i,'<link');edits.push({a:t.start,b:e.to,text:insertAttr(open,` rel="stylesheet" href="${名}"`)});
    }
  }
  检查第一方脚本(脚本们);
  for(const r of 资源)if(s.includes(r.名))throw new Error(`前端资源文件名碰撞：${r.名}`);
  let at=0,out='';for(const e of edits){out+=s.slice(at,e.a)+e.text;at=e.b;}out+=s.slice(at);
  const 入口=Buffer.from(out);return {入口,资源,统计:{原字节:Buffer.byteLength(s),入口字节:入口.length,脚本数:scripts,样式数:styles,资源字节:资源.reduce((n,r)=>n+r.据.length,0)}};
}
