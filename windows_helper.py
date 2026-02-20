"""
FingerLock Windows Helper
Run this on your Windows laptop alongside the browser client.
It listens on a local port and locks/unlocks the Windows screen session.

Requirements:
    pip install requests

Usage:
    python windows_helper.py --laptop-id YOUR_ID --token YOUR_TOKEN --server https://your-app.koyeb.app
"""

import subprocess, time, sys, argparse, threading
import urllib.request, urllib.parse, json, ssl

def lock_screen():
    """Lock Windows screen"""
    subprocess.run(["rundll32.exe", "user32.dll,LockWorkStation"])

def unlock_screen():
    """
    Unlock: simulate pressing Ctrl+Alt+Del then Enter, or use nircmd.
    Easiest: download nircmd.exe and run: nircmd sendkeypress ctrl+alt+del
    OR simply wake the screen (unlock requires user password via Windows API).
    
    For a kiosk / auto-login scenario, you can use:
      subprocess.run(["nircmd.exe", "sendkeypress", "escape"])
    
    NOTE: Windows does not allow programmatic unlock without the user password
    for security reasons. This wakes the screen; user still types PIN/password.
    The FingerLock flow replaces that PIN step by authorizing from the phone.
    """
    # Wake screen
    subprocess.run(["powershell", "-Command",
        "(Add-Type '[DllImport(\"user32.dll\")] public static extern void mouse_event(int f,int x,int y,int z,int e);' "
        "-Name U -PassThru)::mouse_event(0x0001,0,0,0,0)"], shell=True)

def poll_server(server, laptop_id, token, interval=3):
    """Poll the server for lock/unlock commands"""
    last_state = None
    ssl_ctx = ssl.create_default_context()

    print(f"🔐 FingerLock helper started. Polling {server} every {interval}s")

    while True:
        try:
            url = f"{server}/api/laptop/{laptop_id}/status"
            req = urllib.request.urlopen(url, timeout=10, context=ssl_ctx)
            data = json.loads(req.read())
            locked = data.get("locked", True)

            if last_state is None:
                last_state = locked
                print(f"Initial state: {'LOCKED' if locked else 'UNLOCKED'}")
            elif locked != last_state:
                if locked:
                    print("🔒 Lock command received — locking screen")
                    lock_screen()
                else:
                    print("🔓 Unlock command received — waking screen")
                    unlock_screen()
                last_state = locked
        except Exception as e:
            print(f"⚠️  Error: {e}", file=sys.stderr)

        time.sleep(interval)

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--laptop-id", required=True)
    parser.add_argument("--token",     required=True)
    parser.add_argument("--server",    required=True, help="e.g. https://your-app.koyeb.app")
    parser.add_argument("--interval",  type=int, default=3)
    args = parser.parse_args()

    poll_server(args.server, args.laptop_id, args.token, args.interval)
