"""
SMS-Attendance — Local Telegram Bot Long-Polling Runner (@sms_scan_bot)
Run this on your local PC if you are NOT using the Vercel HTTPS webhook:
    python bot_polling.py

Reads TELEGRAM_BOT_TOKEN from environment variable or local .env file.
Zero external pip dependencies (Python 3 standard library only).
"""

import sys
import time

import server
from backend.telegram_bot import (
    BOT_USERNAME,
    get_bot_token,
    handle_telegram_update,
    register_bot_commands,
    telegram_api_call,
)


def main():
    server.init_db()
    token = get_bot_token()
    if not token:
        print("[ERROR] TELEGRAM_BOT_TOKEN is missing! Copy .env.example to .env and set TELEGRAM_BOT_TOKEN.")
        sys.exit(1)

    me = telegram_api_call("getMe", token=token)
    if not me.get("ok"):
        print(f"[ERROR] Telegram authentication failed: {me.get('error')}")
        sys.exit(1)

    # Clear webhook so getUpdates long-polling works cleanly on localhost
    telegram_api_call("deleteWebhook", {"drop_pending_updates": False}, token=token)
    register_bot_commands(token=token)

    bot_name = (me.get("result") or {}).get("username", BOT_USERNAME)
    print("=======================================================")
    print(f"[RUNNING] SMS-Attendance Telegram Bot (@{bot_name}) — Local Polling Mode")
    print(f"[LINK]    https://t.me/{bot_name}")
    print("=======================================================", flush=True)

    offset = 0
    while True:
        try:
            res = telegram_api_call("getUpdates", {"timeout": 25, "offset": offset}, token=token)
            if res.get("ok"):
                for upd in res.get("result") or []:
                    offset = upd["update_id"] + 1
                    try:
                        handle_telegram_update(server.DB_PATH, upd)
                    except Exception as ex:
                        print(f"[Update Error] {ex}", flush=True)
            else:
                time.sleep(3)
        except KeyboardInterrupt:
            print("\nStopping @sms_scan_bot polling...")
            break
        except Exception as e:
            print(f"[Polling Error] {e}", flush=True)
            time.sleep(3)


if __name__ == "__main__":
    main()
