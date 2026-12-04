/* 做卡.exe —— 不装插件也能用它做卡：起一个工作台，然后开浏览器。 */
public class Entry {
  public static int Main(string[] args) {
    Console.OutputEncoding = Encoding.UTF8;
    Shared.Say("");
    Shared.Say("  ================================================");
    Shared.Say("   ElecKoi 制卡工作台");
    Shared.Say("  ================================================");
    Shared.Say("");
    Shared.Say("  （这个窗口别关 —— 关了工作台就停了）");
    Shared.Say("");

    string dir = Shared.SelfDir();
    string 工作室 = Path.Combine(dir, "工作室");
    if (!Directory.Exists(工作室)) {
      Shared.Say("  [X] 找不到「工作室」—— 做卡.exe 要放在它旁边。");
      Shared.Pause();
      return 1;
    }
    string node = Shared.FindNode();
    if (node == null) return Shared.没有node();

    return Shared.Run(node, "server.mjs", 工作室);
  }
}
