#!/bin/sh
# run on the server as root after you pushed new code: sh /opt/codin/codin-server/deploy/update.sh
set -e
cd /opt/codin
git pull --ff-only
cd codin-server
npm ci
npm run build
systemctl restart codin-server
sleep 1
curl -fsS http://127.0.0.1:8080/healthz && echo " <- codin is up"