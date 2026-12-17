#!/usr/bin/env python3
"""Record nav-voice lines with Microsoft Edge neural TTS.

No API key and no per-play charge: this runs once, while building the
clips. Reads a JSON list of {"id", "text"} and writes <id>.mp3.
The text never goes into the filename.
"""

import asyncio
import json
import sys
from pathlib import Path

import edge_tts

VOICE = "en-US-AvaMultilingualNeural"
RATE = "-5%"
PITCH = "-2Hz"


async def one(sem, item, dest):
    path = dest / (item["id"] + ".mp3")
    if path.exists() and path.stat().st_size > 800:
        return
    last = None
    async with sem:
        for attempt in range(6):
            try:
                comm = edge_tts.Communicate(item["text"], VOICE, rate=RATE, pitch=PITCH)
                await comm.save(str(path))
                if path.exists() and path.stat().st_size > 800:
                    return
                last = RuntimeError("short file")
            except Exception as exc:
                last = exc
                await asyncio.sleep(1.2 * (attempt + 1))
    raise SystemExit("tts failed for " + item["id"] + ": " + str(last))


async def main():
    src = Path(sys.argv[1])
    dest = Path(sys.argv[2])
    dest.mkdir(parents=True, exist_ok=True)
    items = json.loads(src.read_text())
    sem = asyncio.Semaphore(12)
    done = {"n": 0}

    async def wrapped(item):
        await one(sem, item, dest)
        done["n"] += 1
        if done["n"] % 25 == 0 or done["n"] == len(items):
            print("spoke " + str(done["n"]) + "/" + str(len(items)), flush=True)

    await asyncio.gather(*(wrapped(item) for item in items))


if __name__ == "__main__":
    asyncio.run(main())
