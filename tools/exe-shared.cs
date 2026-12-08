/* ============================================================
   exe-shared.cs · 三个 exe 共用的那一段
   ------------------------------------------------------------
   **为什么用 C# 现编译，而不是 .cmd 改后缀：**
   用户说「插件文件用 exe 的格式」。真的 exe 双击就能跑、
   不会被杀毒软件当成脚本警告、也能自己判断环境。

   **为什么源码里全是中文却没事：**
   pack.mjs 用 writeFileSync(..., 'utf8') 写，
   再用 Get-Content -Raw -Encoding UTF8 读。
   （PS 5.1 默认按 ANSI 读，那样中文会变乱码 —— 这个坑项目里踩过。）

   **为什么自己解 zip：**
   Add-Type 编出来的 exe 加载不到 System.IO.Compression
   （实测：抛异常时连 ToString 都失败）。
   我们的包是 store-only，解析就是照着中央目录抄字节，几十行的事。
   ============================================================ */
using System;
using System.IO;
using System.IO.Compression;
using System.Text;
using System.Diagnostics;
/* ============================================================
   **程序集元数据插在这里 —— 别挪到上面去。**
   ------------------------------------------------------------
   C# 有条硬规矩：**所有 `using` 必须排在 assembly 属性前面**。
   我第一次把属性段拼在最前头，编译器当场报
   「using 子句必须位于命名空间或类型声明中的其他元素之前」。

   所以留这个标记，`pack.mjs` 把属性段替换到**这里**（using 之后、
   类型声明之前）。留标记而不是让 pack 自己去数 using ——
   以后加一行 using 也不会错位。
   ============================================================ */
using System.Reflection;
/* __版本属性__ */

public static class ZipIn {
  static uint U16(byte[] b, int i) { return (uint)(b[i] | (b[i + 1] << 8)); }
  static uint U32(byte[] b, int i) { return (uint)(b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)); }

  public static int Extract(byte[] z, string dst) {
    int eocd = -1;
    for (int i = z.Length - 22; i >= 0 && i > z.Length - 66000; i--) {
      if (U32(z, i) == 0x06054b50u) { eocd = i; break; }
    }
    if (eocd < 0) throw new Exception("这个包里没有中央目录，不像是个 zip");
    int count = (int)U16(z, eocd + 10);
    int p = (int)U32(z, eocd + 16);
    int 写了 = 0;
    for (int k = 0; k < count; k++) {
      if (U32(z, p) != 0x02014b50u) throw new Exception("中央目录第 " + k + " 条不对");
      uint method = U16(z, p + 10);
      uint compSize = U32(z, p + 20);
      uint size = U32(z, p + 24);
      int nameLen = (int)U16(z, p + 28);
      int extraLen = (int)U16(z, p + 30);
      int commentLen = (int)U16(z, p + 32);
      int localAt = (int)U32(z, p + 42);
      string name = Encoding.UTF8.GetString(z, p + 46, nameLen);
      p += 46 + nameLen + extraLen + commentLen;
      if (name.Length == 0 || name[name.Length - 1] == '/') continue;

      /* **挡一下 ../** —— 包里带着路径穿越的话，别写出去 */
      string rel = name.Replace('/', Path.DirectorySeparatorChar);
      if (rel.Contains("..")) throw new Exception("包里有个可疑路径：" + name);

      int lNameLen = (int)U16(z, localAt + 26);
      int lExtraLen = (int)U16(z, localAt + 28);
      int dataAt = localAt + 30 + lNameLen + lExtraLen;
      string full = Path.Combine(dst, rel);
      Directory.CreateDirectory(Path.GetDirectoryName(full));
      using (var f = File.Create(full)) {
        if (method == 0) {
          f.Write(z, dataAt, (int)size);
        } else if (method == 8) {
          using (var ms = new MemoryStream(z, dataAt, (int)compSize, false))
          using (var ds = new DeflateStream(ms, CompressionMode.Decompress)) {
            ds.CopyTo(f);
          }
        } else {
          throw new Exception("不支持的压缩方式(" + method + ")：" + name);
        }
      }
      写了++;
    }
    return 写了;
  }
}

public static class Shared {
  public static void Say(string s) { Console.WriteLine(s); }
  public static void Skip() { Console.WriteLine(""); }

  /* 双击时窗口别一闪就没；脚本调用时不阻塞。
     stdin 被重定向 = 有人在管道里调它 → 不等。 */
  public static void Pause() {
    try {
      if (Console.IsInputRedirected) return;
      if (Environment.GetEnvironmentVariable("DSH_NO_PAUSE") != null) return;
      Console.WriteLine("");
      Console.WriteLine("按回车关掉这个窗口…");
      Console.ReadLine();
    } catch (Exception) {}
  }

  public static string SelfDir() {
    return Path.GetDirectoryName(System.Reflection.Assembly.GetExecutingAssembly().Location);
  }

  /* **找 node.exe。** 找不到要让用户看懂怎么办，
     不能静默失败 —— 那样双击只会闪一下，什么都不知道。 */
  public static string FindNode() {
    var path = Environment.GetEnvironmentVariable("PATH");
    if (path != null) {
      foreach (var d in path.Split(';')) {
        var t = d.Trim();
        if (t.Length == 0) continue;
        try { var f = Path.Combine(t, "node.exe"); if (File.Exists(f)) return f; } catch (Exception) {}
      }
    }
    var 常见 = new string[] {
      Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "nodejs", "node.exe"),
      Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), "nodejs", "node.exe"),
      Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", "nodejs", "node.exe")
    };
    foreach (var f in 常见) { try { if (File.Exists(f)) return f; } catch (Exception) {} }
    return null;
  }

  /* ============================================================
     **找一个真的装着的浏览器 exe。**
     ------------------------------------------------------------
     为什么不能只用 `cmd /c start <网址>`：
     它的做法是「问系统：http 谁来开」。而用户那台机器上那条记录
     指向一个**早就不存在的 firefox.exe** —— 于是 Windows 弹
     「找不到应用程序」，网址根本没打开。

     **而这条提示恰恰是给「还没装好的人」看的 —— 打不开最要命。**
     （同一招在 plugin/lib/studio.mjs 和 server.mjs 里也有；三处都要有。）
     ============================================================ */
  public static string FindBrowser() {
    var pf = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
    var pf86 = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86);
    var la = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
    var 单 = new string[] {
      Path.Combine(pf86, "Microsoft", "Edge", "Application", "msedge.exe"),
      Path.Combine(pf, "Microsoft", "Edge", "Application", "msedge.exe"),
      Path.Combine(pf, "Google", "Chrome", "Application", "chrome.exe"),
      Path.Combine(pf86, "Google", "Chrome", "Application", "chrome.exe"),
      Path.Combine(la, "Google", "Chrome", "Application", "chrome.exe"),
      Path.Combine(pf, "Mozilla Firefox", "firefox.exe"),
      Path.Combine(pf86, "Mozilla Firefox", "firefox.exe"),
      Path.Combine(pf, "BraveSoftware", "Brave-Browser", "Application", "brave.exe"),
      Path.Combine(pf86, "360Chrome", "Chrome", "Application", "360chrome.exe"),
      Path.Combine(pf86, "360se6", "Application", "360se.exe"),
      Path.Combine(pf86, "Tencent", "QQBrowser", "QQBrowser.exe")
    };
    foreach (var f in 单) {
      try { if (File.Exists(f)) return f; } catch (Exception) {}
    }
    return null;
  }

  /* 打开一个网址。**先自己找浏览器**，实在没有才退回系统关联。
     返回 true = 我们自己拉起来了（多半成）；false = 交给系统了。 */
  public static bool OpenUrl(string url) {
    var b = FindBrowser();
    if (b != null) {
      try {
        var psi = new ProcessStartInfo(b, (char)34 + url + (char)34);
        psi.UseShellExecute = false;
        Process.Start(psi);
        return true;
      } catch (Exception) {}
    }
    try {
      Process.Start("cmd", "/c start " + (char)34 + (char)34 + " " + url);
    } catch (Exception) {}
    return false;
  }

  /* 没装 node 时的话。**要说清楚下一步干什么**，不是一句「失败了」。
     而且那一步（打开下载页）**得真的打得开** —— 见 FindBrowser 上面那段。 */
  public static int 没有node() {
    Say("");
    Say("  [X] 没找到 Node.js。");
    Skip();
    Say("      工作台是用 Node.js 跑的，所以要先装它。");
    Skip();
    Say("      去这里下「LTS」那个版本： https://nodejs.org/");
    Say("      一路下一步装完，然后【重启一下电脑】，再双击一次这个「安装.exe」。");
    Skip();
    if (OpenUrl("https://nodejs.org/")) {
      Say("      （下载页应该已经开了 —— 没开就自己复制上面那个地址）");
    } else {
      Say("      （没找到能用的浏览器，帮你开不了 —— 自己复制上面那个地址）");
    }
    return 1;
  }

  /* 跑一个子进程，**输出直接接到当前窗口** —— 作者要看得到进度和报错。 */
  public static int Run(string exe, string args, string cwd) {
    var psi = new ProcessStartInfo(exe, args);
    psi.WorkingDirectory = cwd;
    psi.UseShellExecute = false;
    var p = Process.Start(psi);
    p.WaitForExit();
    return p.ExitCode;
  }

  public static string Q(string s) { return "\"" + s + "\""; }

  /* ---------- 贴在文件尾巴上的负载 ---------- */
  const string MARK = "PKPAYLOAD1";
  const string MARK2 = "PKPAYLOAD2";   /* 单文件版多带一份「说明」 */

  public static byte[] ReadPayload() {
    try {
      string self = System.Reflection.Assembly.GetExecutingAssembly().Location;
      var all = File.ReadAllBytes(self);
      var mark = Encoding.ASCII.GetBytes(MARK);
      /* **不能只取最后一个标记。** 负载 zip 里可能原样出现 PKPAYLOAD1
         （打包时把本仓库源码也装进去了），从后往前取最后一个会拿到假标记。
         只认「长度字段正好接到文件尾」的那一个 —— 判据与 lib-exe.mjs 一致。 */
      int at = -1;
      int len = 0;
      for (int i = all.Length - mark.Length - 4; i >= 0; i--) {
        bool ok = true;
        for (int k = 0; k < mark.Length; k++) if (all[i + k] != mark[k]) { ok = false; break; }
        if (!ok) continue;
        int l = BitConverter.ToInt32(all, i + mark.Length);
        if (l > 0 && i + mark.Length + 4 + l == all.Length) { at = i; len = l; break; }
      }
      if (at < 0) return null;
      var z = new byte[len];
      Array.Copy(all, at + mark.Length + 4, z, 0, len);
      return z;
    } catch (Exception) { return null; }
  }
}
