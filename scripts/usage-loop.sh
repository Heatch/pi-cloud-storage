#!/bin/sh
set -eu

while true; do
  df -Pk /data | awk 'NR==2 {
    total = $2 * 1024;
    used  = $3 * 1024;
    free  = $4 * 1024;
    pct   = (total > 0) ? (used / total) * 100 : 0;
    printf "{\"total\":%.0f,\"used\":%.0f,\"free\":%.0f,\"percent\":%.2f}\n", total, used, free, pct;
  }' > /out/usage.tmp && mv /out/usage.tmp /out/usage.json
  sleep 15
done
