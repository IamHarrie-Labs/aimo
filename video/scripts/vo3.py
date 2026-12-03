# Bridge line between the first demo and the commerce film (AimoBridge).
import asyncio, json, sys, edge_tts
VOICE="en-US-EmmaMultilingualNeural"; RATE="+8%"
LINES={"b1":"One more thing. AIMO checks what your agent remembers. It also checks what your agent pays for."}
async def one(k,t,out):
    c=edge_tts.Communicate(t,VOICE,rate=RATE,boundary="WordBoundary"); words=[]
    with open(f"{out}/{k}.mp3","wb") as f:
        async for ch in c.stream():
            if ch["type"]=="audio": f.write(ch["data"])
            elif ch["type"]=="WordBoundary": words.append({"w":ch["text"],"s":ch["offset"]/1e7,"d":ch["duration"]/1e7})
    return words
async def main(out):
    json.dump({k:{"text":t,"words":await one(k,t,out)} for k,t in LINES.items()} if False else {k:{"text":t,"words":await one(k,t,out)} for k,t in LINES.items()},open(f"{out}/timings.json","w"),indent=1)
asyncio.run(main(sys.argv[1]))
