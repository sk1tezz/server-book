#!/bin/sh
set -eu
umask 077
until pg_isready -h db -U "$POSTGRES_USER" -d "$POSTGRES_DB"; do sleep 3; done
while :; do
  file="/backups/serverbook-$(date -u +%Y%m%d-%H%M%S).dump"
  pg_dump -h db -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc -f "$file.part"
  mv "$file.part" "$file"
  echo "Backup complete $file"
  find /backups -type f -name 'serverbook-*.dump' -mtime "+$BACKUP_RETENTION_DAYS" -delete
  sleep "$BACKUP_INTERVAL_SECONDS"
done
