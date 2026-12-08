# -*- coding: utf-8 -*-
"""独立零插件一键启动器 · Qwen3-TTS 1.7B 本地语音服务（端口 8088）

特性：
  1. 自动禁用 Windows 控制台 QuickEdit 模式（误点黑框绝不卡死冻结服务）；
  2. 自动防端口重复启动冲突；
  3. 启动时打印本机地址与局域网手机连接 IP；
  4. 完全独立运行，与任何 ElecKoi 制卡插件无关。
"""
import ctypes
import os
import socket
import subprocess
import sys

PORT = int(os.environ.get("QWEN_TTS_PORT", "8088"))


def set_title(title: str) -> None:
    try:
        ctypes.windll.kernel32.SetConsoleTitleW(title)
    except Exception:
        pass


def disable_quick_edit() -> None:
    """Disable Windows console QuickEdit mode so clicking the window never freezes the server."""
    try:
        STD_INPUT_HANDLE = -10
        ENABLE_QUICK_EDIT_MODE = 0x0040
        ENABLE_EXTENDED_FLAGS = 0x0080
        k32 = ctypes.windll.kernel32
        h = k32.GetStdHandle(STD_INPUT_HANDLE)
        mode = ctypes.c_uint32()
        if k32.GetConsoleMode(h, ctypes.byref(mode)):
            new_mode = (mode.value & ~ENABLE_QUICK_EDIT_MODE) | ENABLE_EXTENDED_FLAGS
            k32.SetConsoleMode(h, new_mode)
    except Exception:
        pass


def port_in_use(port: int) -> bool:
    s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    s.settimeout(0.6)
    try:
        return s.connect_ex(("127.0.0.1", port)) == 0
    finally:
        s.close()


def get_lan_ips() -> list[str]:
    ips = set()
    try:
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            ip = info[4][0]
            if not ip.startswith(("127.", "169.254.")):
                ips.add(ip)
    except Exception:
        pass
    return sorted(ips)


def main() -> int:
    disable_quick_edit()
    set_title(f"千问独立本地语音 API v1.8.2 (Qwen3-TTS 1.7B · 端口 {PORT})")
    print("================================================================")
    print("  千问 Qwen3-TTS 1.7B 独立本地语音服务（36 声型 · 无需任何制卡插件）")
    print("================================================================")

    if port_in_use(PORT):
        print(f"[提示] 端口 {PORT} 已有语音服务正在运行，无需重复启动！")
        print("       可直接回到角色卡里点击「测试连接并试听」。")
        print("================================================================")
        return 0

    print(f"  电脑本机直连 : http://127.0.0.1:{PORT}")
    lan_ips = get_lan_ips()
    if lan_ips:
        for ip in lan_ips:
            print(f"  手机局域网连 : http://{ip}:{PORT}")
    else:
        print("  手机局域网连 : (未检测到局域网 IP)")
    print("  游玩期间请保持本窗口开启；不玩时直接关窗即可释放显存。")
    print("================================================================")

    if "--dry-run" in sys.argv:
        print("[自检] 独立本地语音启动器运行正常。")
        return 0

    print("正在加载 Qwen3-TTS 1.7B Base 模型与 36 声型参考库（约 5~10 秒）...\n", flush=True)
    server_script = os.path.join(os.path.dirname(os.path.abspath(__file__)), "galgame_api_server.py")
    return subprocess.call([sys.executable, "-X", "utf8", server_script])


if __name__ == "__main__":
    raise SystemExit(main())
