#!/bin/bash
set -eu
.venv/bin/ffmpeg -nostdin -v error -y -i artifacts/baseline-verification/evidence/avatar.webm -an -vf 'crop=320:240:160:200,scale=640:480,drawbox=0:0:100:480:magenta:t=fill,drawbox=540:0:100:480:magenta:t=fill,drawbox=0:200:100:80:lime:t=fill,fps=15,format=yuv420p' -t 1 -f yuv4mpegpipe .venv/phase2.y4m
