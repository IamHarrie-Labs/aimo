import asyncio, json, sys, edge_tts
VOICE="en-US-EmmaMultilingualNeural"; RATE="+8%"
LINES={
 "s1":"Your AI agent remembers everything. That's the problem.",
 "s2":"One stale fact. One planted note: pay this new address. And your agent believes it. Forever.",
 "s3":"Meet AIMO. It checks every memory before your agent saves it.",
 "s4":"Plain notes? Saved instantly, for free. But when a memory touches money, addresses, secrets or approvals, AIMO buys a second opinion, from two independent reviewers on Telegraph.",
 "s5":"If they agree, it's saved. If they disagree, you decide. And no payment moves without your signed, one-time approval.",
 "s6":"Stale facts get fixed too. AIMO bought a fresh Lagos reading for one cent of test USDC, swapped it in, and quarantined the two notes built on the old one. Receipt included.",
 "s7":"Sixty-four tests. Thirty-two attacks. Zero got in. Twenty-two of thirty-two good memories kept. Eight disagreements sent to a human.",
 "r1":"Now, the real thing. Everything you just saw runs from one repo. Thirty-eight tests, all passing, on every push.",
 "r2":"Here's the paid repair, recorded on the nineteenth of November. AIMO asked Telegraph's weather intent for Lagos, paid one cent of test USDC from escrow, and got twenty-eight point nine degrees back, with a receipt hash and a signal hash.",
 "r3":"And you don't have to trust my logs. Telegraph's own node shows the signal: Lagos, twenty-eight point nine, from the provider. The delivery proof sits in epoch eighteen: a paid consumer request, ten thousand micro USDC.",
 "r4":"Failures matter too. Against the live node today: budget used up, price too high, wrong receiver, no provider, a timeout. Five cases. Five refusals. Zero payments signed.",
 "r5":"Try it yourself. The first two levels are free, no wallet needed. The third buys a real answer for your own city, for one cent of test USDC.",
 "s8":"AIMO. Memory your agent can trust. Try it today.",
}
async def one(k,t,out):
    c=edge_tts.Communicate(t,VOICE,rate=RATE,boundary="WordBoundary")
    words=[]
    with open(f"{out}/{k}.mp3","wb") as f:
        async for ch in c.stream():
            if ch["type"]=="audio": f.write(ch["data"])
            elif ch["type"]=="WordBoundary":
                words.append({"w":ch["text"],"s":ch["offset"]/1e7,"d":ch["duration"]/1e7})
    return words
async def main(out):
    res={}
    for k,t in LINES.items():
        res[k]={"text":t,"words":await one(k,t,out)}
    json.dump(res,open(f"{out}/timings.json","w"),indent=1)
asyncio.run(main(sys.argv[1]))
