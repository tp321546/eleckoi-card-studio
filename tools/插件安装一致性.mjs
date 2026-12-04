import fs from 'node:fs';
import path from 'node:path';
const core=['lib/studio.mjs','lib/index.js','lib/engine.js','lib/button.js','lib/client.js','lib/g08-constants.mjs','lib/trusted-work.mjs','lib/g08-trusted-work.mjs','lib/conversation-archive-import.mjs','cordis.patch.yml','package.json'];
// Compare expected shipped files only. User projects, private settings and extra installed files are not release inputs.
export function comparePluginInstall(source,installed){
 const files=[...core],issues=[];
 const studio=path.join(source,'工作室');
 if(!fs.existsSync(studio))issues.push({path:'工作室',reason:'source-missing'});
 else {
  function walk(relative){
   for(const entry of fs.readdirSync(path.join(source,relative),{withFileTypes:true})){
    const name=relative+'/'+entry.name;
    if(['projects','private','node_modules'].includes(entry.name))continue;
    if(entry.isSymbolicLink()){issues.push({path:name,reason:'source-link'});continue;}
    if(entry.isDirectory())walk(name);
    else if(entry.isFile())files.push(name);
   }
  }
  walk('工作室');
  if(!files.includes('工作室/prototype/index.html'))issues.push({path:'工作室/prototype/index.html',reason:'source-missing'});
 }
 for(const relative of files){
  const a=path.join(source,relative),b=path.join(installed,relative);
  if(!fs.existsSync(a)){issues.push({path:relative,reason:'source-missing'});continue;}
  if(!fs.existsSync(b)){issues.push({path:relative,reason:'installed-missing'});continue;}
  const target=fs.lstatSync(b);
  if(!target.isFile()||target.isSymbolicLink()){issues.push({path:relative,reason:'installed-not-file'});continue;}
  if(!fs.readFileSync(a).equals(fs.readFileSync(b)))issues.push({path:relative,reason:'different'});
 }
 return {checked:files.length,issues};
}
