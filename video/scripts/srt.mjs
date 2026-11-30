import fs from "node:fs";
const t = JSON.parse(fs.readFileSync("public/vo/timings.json", "utf8"));
const D = { s1: 180, s2: 258, s3: 180, s4: 384, s5: 270, s6: 366, s7: 318, r1: 255, r2: 455, r3: 445, r4: 420, r5: 306, s8: 210 };
const FPS = 30, OFF = 12 / FPS;
let start = 0, n = 0, out = "";
const ts = (s) => { const ms = Math.round(s * 1000); const h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60, sec = Math.floor(ms / 1000) % 60, r = ms % 1000; return `${String(h).padStart(2,"0")}:${String(m).padStart(2,"0")}:${String(sec).padStart(2,"0")},${String(r).padStart(3,"0")}`; };
for (const id of Object.keys(D)) {
  const base = start / FPS + OFF;
  const words = t[id].words;
  // split the scene text into sentences and map onto word timings
  const sentences = t[id].text.match(/[^.?!]+[.?!]+/g) ?? [t[id].text];
  let wi = 0;
  for (const sent of sentences) {
    const count = sent.trim().split(/\s+/).length;
    const ws = words.slice(wi, wi + count); wi += count;
    if (!ws.length) continue;
    // break long sentences into ~8-word chunks
    for (let i = 0; i < ws.length; i += 8) {
      const chunk = ws.slice(i, i + 8);
      const text = sent.trim().split(/\s+/).slice(i, i + 8).join(" ");
      n++;
      out += `${n}\n${ts(base + chunk[0].s)} --> ${ts(base + chunk.at(-1).s + chunk.at(-1).d + 0.15)}\n${text}\n\n`;
    }
  }
  start += D[id];
}
fs.writeFileSync(process.argv[2], out);
console.log(n, "captions");
