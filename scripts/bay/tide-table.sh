#!/bin/sh
# Rebuild data/bay/tide-highs.json from NOAA's high/low predictions for San Francisco (9414290).
# Usage: sh scripts/bay/tide-table.sh 20261229 20270630
set -e
tmp=$(mktemp)
curl -sf --retry 30 --retry-delay 10 --retry-all-errors -m 60 -o "$tmp" "https://api.tidesandcurrents.noaa.gov/api/prod/datagetter?product=predictions&interval=hilo&begin_date=$1&end_date=$2&datum=MLLW&units=english&time_zone=gmt&station=9414290&format=json&application=flood-map"
node scripts/bay/tide-table.mjs "$tmp" > data/bay/tide-highs.json.new
mv data/bay/tide-highs.json.new data/bay/tide-highs.json
