"""Reads {"text", "speaker"} from stdin. Writes one line of JSON to stdout, [[word, second], …], and after it the MP3.
Ends with 2 when asking again cannot help, and with 1 when it may."""

import asyncio
import json
import sys


def stop(code: int, why: str) -> None:
    sys.stderr.buffer.write(why.encode("utf-8"))
    sys.stderr.flush()
    sys.exit(code)


INSTALL = f'Chạy: "{sys.executable}" -m pip install -r requirements.txt'
try:
    import edge_tts
except ImportError:
    stop(2, f"chưa cài edge-tts. {INSTALL}")


async def speak(text: str, speaker: str) -> bytes:
    sound, words = bytearray(), []
    async for piece in edge_tts.Communicate(text, speaker, boundary="WordBoundary").stream():
        if piece["type"] == "audio":
            sound += piece["data"]
        elif piece["type"] == "WordBoundary":
            words.append([piece["text"], piece["offset"] / 10_000_000])
    return json.dumps(words).encode() + b"\n" + sound


job = json.loads(sys.stdin.buffer.read())
try:
    spoken = asyncio.run(asyncio.wait_for(speak(job["text"], job["speaker"]), 60))
except ValueError as error:
    stop(2, str(error))
except asyncio.TimeoutError:
    stop(1, "quá 60 giây không trả lời")
except Exception as error:
    if getattr(error, "status", None) == 403:
        stop(2, f"dịch vụ từ chối (403), thường vì bản edge-tts đã cũ. {INSTALL}")
    # Measured: a voice that does not exist closes with 1007 every time, a passing trouble with 1006.
    if "close code 1007" in str(error):
        stop(2, f"Edge không có giọng {job['speaker']}")
    stop(1, f"{type(error).__name__}: {error}")
sys.stdout.buffer.write(spoken)
