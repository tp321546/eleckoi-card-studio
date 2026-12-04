/* 卸载.exe —— 把插件从 ElecKoi 里摘掉。卡和工作室都不动。 */
public class Entry {
  public static int Main(string[] args) {
    Console.OutputEncoding = Encoding.UTF8;
    Shared.Say("");
    Shared.Say("  ================================================");
    Shared.Say("   ElecKoi 卡制作器 —— 卸载");
    Shared.Say("  ================================================");
    Shared.Say("");
    Shared.Say("  把插件从 ElecKoi 里摘掉。");
    Shared.Say("  **你的卡和工作室都不动。**");
    Shared.Say("");

    string dir = Shared.SelfDir();
    string 安装脚本 = Path.Combine(dir, "插件", "install.mjs");
    if (!File.Exists(安装脚本)) {
      Shared.Say("  [X] 找不到「插件\\install.mjs」—— 卸载.exe 要放在它旁边。");
      Shared.Pause();
      return 1;
    }
    string node = Shared.FindNode();
    if (node == null) return Shared.没有node();

    int 码 = Shared.Run(node, Shared.Q(安装脚本) + " --uninstall", dir);
    Shared.Skip();
    Shared.Say(码 == 0 ? "  摘掉了。重启 ElecKoi 生效。" : "  [X] 没成功（退出码 " + 码 + "）。");
    Shared.Pause();
    return 码;
  }
}
