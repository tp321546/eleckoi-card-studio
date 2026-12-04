/* 安装.exe —— 双击就装。
   如果自己尾巴上贴着负载（单文件版），先解压再装。 */
public class Entry {
  public static int Main(string[] args) {
    Console.OutputEncoding = Encoding.UTF8;
    Shared.Say("");
    Shared.Say("  ================================================");
    Shared.Say("   ElecKoi 卡制作器");
    Shared.Say("  ================================================");
    Shared.Say("");

    string dir = Shared.SelfDir();

    /* ============================================================
       **两个身份：**
         ① 文件夹版：旁边就有「工作室/」和「插件/」→ 直接装
         ② 单文件版：尾巴上贴着整个包的 zip → 先解压，再让解出来的那个装
       ============================================================ */
    var payload = Shared.ReadPayload();
    if (payload != null) {
      /* 包里自带「ElecKoi卡制作器/」这一层，所以解到**上一层**就行。 */
      string 目标 = dir;
      Shared.Say("  正在解压到： " + 目标);
      Shared.Say("");
      try {
        int n = ZipIn.Extract(payload, 目标);
        Shared.Say("  解压好了，一共 " + n + " 个文件。");
        Shared.Skip();
      } catch (Exception e) {
        Shared.Say("  [X] 解压失败： " + e.Message);
        Shared.Skip();
        Shared.Pause();
        return 1;
      }
      string 里面那个 = Path.Combine(dir, "ElecKoi卡制作器", "安装.exe");
      if (!File.Exists(里面那个)) {
        Shared.Say("  [X] 解压完了却没找到「安装.exe」—— 包可能坏了。");
        Shared.Pause();
        return 1;
      }
      return Shared.Run(里面那个, "", 目标);
    }

    string 工作室 = Path.Combine(dir, "工作室");
    string 安装脚本 = Path.Combine(dir, "插件", "install.mjs");

    if (!Directory.Exists(工作室) || !File.Exists(安装脚本)) {
      Shared.Say("  [X] 这个目录里没有「工作室」或者「插件」——");
      Shared.Say("      安装.exe 要和它们放在一起。");
      Shared.Skip();
      Shared.Say("      现在这个目录是： " + dir);
      Shared.Skip();
      Shared.Say("      是不是只把「安装.exe」单独拷出来了？");
      Shared.Say("      要拷就拷整个文件夹。");
      Shared.Pause();
      return 1;
    }

    string node = Shared.FindNode();
    if (node == null) { int 码0 = Shared.没有node(); Shared.Pause(); return 码0; }

    Shared.Say("  用这个 node： " + node);
    Shared.Skip();
    Shared.Say("  正在安装…");
    Shared.Skip();

    int 码 = Shared.Run(node, Shared.Q(安装脚本) + " --root " + Shared.Q(工作室), dir);

    Shared.Skip();
    if (码 != 0) {
      Shared.Say("  [X] 安装脚本没跑成功（退出码 " + 码 + "）。");
      Shared.Say("      上面那些字就是原因。");
      Shared.Pause();
      return 码;
    }

    Shared.Say("  ================================================");
    Shared.Say("   装完了。现在【重启 ElecKoi】。");
    Shared.Say("  ================================================");
    Shared.Skip();
    Shared.Say("  重启之后，ElecKoi **左边那列图标的最下面**会多一个蓝色的「做卡」，");
    Shared.Say("  点它就打开做卡界面。（找不到就往下看日志里那行「入口已挂上」）");
    Shared.Skip();
    Shared.Say("  你的卡存在： " + Path.Combine(工作室, "projects"));
    Shared.Say("  **这个文件夹别删、别挪。** 挪了要重新双击一次安装.exe。");
    Shared.Pause();
    return 0;
  }
}
