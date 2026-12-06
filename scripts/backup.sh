#!/usr/bin/env bash
set -euo pipefail
umask 077
: "${BACKUP_DIR:?Set BACKUP_DIR to a private backup directory}"
: "${PGPASSFILE:?Set PGPASSFILE to a protected PostgreSQL password file}"
export PGHOST="${PGHOST:-127.0.0.1}" PGPORT="${PGPORT:-5432}" PGUSER="${PGUSER:-creatorhub}" PGDATABASE="${PGDATABASE:-creatorhub}" PGPASSFILE
mkdir -p "$BACKUP_DIR"
tmp=$(mktemp "$BACKUP_DIR/.creatorhub-backup.XXXXXXXX")
trap 'rm -f "$tmp"' EXIT
pg_dump --format=custom --no-owner --no-privileges --file="$tmp"
test -s "$tmp"
out="$BACKUP_DIR/creatorhub-$(date -u +%Y%m%dT%H%M%SZ)-$$.dump"
mv "$tmp" "$out"
trap - EXIT
# Remove only CreatorHub dumps older than 7 days, after a successful backup.
find "$BACKUP_DIR" -maxdepth 1 -type f -name 'creatorhub-*.dump' -mtime +7 -delete
printf 'Backup created: %s\n' "$out"
