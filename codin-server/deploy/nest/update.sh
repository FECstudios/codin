set -e
cd ~/codin
git pull --ff-only
cd codin-server
npm ci
npm run build
systemctl --user restart codin
sleep 2
PORT=$(grep '^PORT=' ~/.config/codin/codin.env | cut -d= -f2)
curl -fsS "http://127.0.0.1:$PORT/healthz" && echo " <- codin is up" 