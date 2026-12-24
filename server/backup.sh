#!/bin/sh
# One dump a day, the last 14 kept. A dump gets its final name only once it is complete.
set -u
DIR="${BACKUP_DIR:-/backups}"
once() {
  f="$DIR/martelo-$(date -u +%Y%m%d-%H%M%S).dump"
  if pg_dump -Fc -f "$f.part" && mv "$f.part" "$f"; then
    chmod 600 "$f"; echo "backup: $(basename "$f")"
    ls -1t "$DIR"/martelo-*.dump | tail -n +15 | while read -r old; do rm -f "$old"; done
  else rm -f "$f.part"; echo "backup FAILED" >&2; return 1; fi
}
if [ "${1:-}" = loop ]; then
  while :; do
    if [ -z "$(find "$DIR" -name 'martelo-*.dump' -mmin -1380 2>/dev/null)" ]; then once || true; fi
    sleep 1800
  done
else once; fi
