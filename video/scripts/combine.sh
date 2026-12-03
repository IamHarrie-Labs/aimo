#!/bin/sh
# Builds the combined film (output/video/aimo-full.mp4): the first demo up to
# its closing card (127.9 s), the bridge, then the agentic commerce film.
#   npm run render && npm run render:commerce
#   npx remotion render AimoBridge ../output/video/aimo-bridge.mp4 --codec h264 --crf 18
#   sh scripts/combine.sh
cd ../output/video || exit 1
ffmpeg -y -loglevel error -i aimo-demo.mp4 -i aimo-bridge.mp4 -i aimo-commerce.mp4 -filter_complex "
[0:v]trim=0:127.9,setpts=PTS-STARTPTS,fps=30,format=yuv420p,fade=t=out:st=127.5:d=0.4[v0];
[0:a]atrim=0:127.9,asetpts=PTS-STARTPTS,aresample=48000,afade=t=out:st=127.4:d=0.5[a0];
[1:v]fps=30,format=yuv420p,setpts=PTS-STARTPTS[v1];[1:a]aresample=48000,asetpts=PTS-STARTPTS[a1];
[2:v]fps=30,format=yuv420p,setpts=PTS-STARTPTS[v2];[2:a]aresample=48000,asetpts=PTS-STARTPTS[a2];
[v0][a0][v1][a1][v2][a2]concat=n=3:v=1:a=1[v][a0c];[a0c]loudnorm=I=-14:TP=-2:LRA=11[a]" \
  -map "[v]" -map "[a]" -c:v libx264 -crf 21 -maxrate 10M -bufsize 20M -preset slow \
  -c:a aac -b:a 192k -ar 48000 -movflags +faststart aimo-full.mp4
