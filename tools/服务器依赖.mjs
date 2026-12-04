import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

// 使用 Node 自带解析器读取静态模块请求，不执行服务器，也不把注释/字符串当依赖。
// 动态 import、运行时读文件资源不属于这个集合，仍由各自资源复制与实跑检查覆盖。
export function collectServerDependencies(root, entry = 'server.mjs') {
  if (!vm.SourceTextModule) {
    return JSON.parse(execFileSync(process.execPath,
      ['--experimental-vm-modules', fileURLToPath(import.meta.url), '--scan', root, entry],
      { encoding: 'utf8', windowsHide: true, maxBuffer: 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] }));
  }
  root = fs.realpathSync(root);
  const visited = new Set(), files = [];
  function inside(file) {
    const rel = path.relative(root, file);
    if (!rel || rel === '..' || rel.startsWith('..' + path.sep) || path.isAbsolute(rel))
      throw new Error('服务器依赖越出项目根：' + file);
    return rel;
  }
  function visit(file) {
    const rel = inside(file);
    const real = fs.realpathSync(file);
    inside(real);
    if (real !== file) throw new Error('服务器依赖不允许符号链接或路径别名：' + file);
    if (visited.has(rel)) return;
    visited.add(rel);
    files.push(rel.split(path.sep).join('/'));
    const mod = new vm.SourceTextModule(fs.readFileSync(file, 'utf8'), { identifier: file });
    for (const spec of mod.dependencySpecifiers) {
      if (spec.startsWith('node:')) continue;
      if (!spec.startsWith('./') && !spec.startsWith('../'))
        throw new Error('工作室依赖不是本地文件或 Node 内置模块：' + spec);
      visit(path.resolve(path.dirname(file), spec));
    }
  }
  visit(path.resolve(root, entry));
  return files;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url) && process.argv[2] === '--scan') {
  process.stdout.write(JSON.stringify(collectServerDependencies(process.argv[3], process.argv[4])));
}
