"""Reads {"text", "voice", "resource"} from stdin. Writes one line of JSON to stdout, [[word, second], …], and after it the MP3.
Ends with 2 when asking again cannot help, and with 1 when it may."""

import json
import sys
import time


def stop(code: int, why: str) -> None:
    sys.stderr.buffer.write(why.encode("utf-8"))
    sys.stderr.flush()
    sys.exit(code)


try:
    import requests
    from capcut_tts_api import client as capcut
except ImportError:
    stop(2, f'chưa cài capcut-tts-api. Chạy: "{sys.executable}" -m pip install -r requirements.txt')

# The package always asks without the times of the words. They come when this one mark says so, and it is not signed.
plain = capcut.compact_json
capcut.compact_json = lambda o: plain({**o, "need_subtitle_timestamp": True} if isinstance(o, dict) and "need_subtitle_timestamp" in o else o)


def first(answer: dict) -> dict:
    return ((answer.get("data") or {}).get("tasks") or [{}])[0]


def speak(job: dict) -> bytes:
    door, until = capcut.CapCutClient(), time.monotonic() + 60
    given = door.create_tts_task(texts=[job["text"]], voice=job["voice"], resource_id=job["resource"])
    task = first(given)
    if not task.get("id"):
        raise RuntimeError(f"CapCut không nhận: {json.dumps(given, ensure_ascii=False)[:200]}")
    while time.monotonic() < until:
        time.sleep(0.5)
        now = first(door.query_tts_task(task["id"], task["token"]))
        if now.get("status") == "failed":
            raise RuntimeError(f"CapCut không đọc được: {json.dumps(now, ensure_ascii=False)[:200]}")
        if now.get("status") in ("succeed", "success"):
            said = json.loads(now["payload"])["audio_subtitles"][0]
            sound = requests.get(said["speech_url"], timeout=30)
            sound.raise_for_status()
            words = [[u["word"], u["start_time"] / 1000] for u in said.get("utterances") or []]
            return json.dumps(words).encode() + b"\n" + sound.content
    raise TimeoutError("quá 60 giây không trả lời")


job = json.loads(sys.stdin.buffer.read())
try:
    spoken = speak(job)
except Exception as error:
    stop(1, f"{type(error).__name__}: {error}")
sys.stdout.buffer.write(spoken)
