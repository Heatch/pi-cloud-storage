#!/usr/bin/env bash
set -euo pipefail

if [[ $EUID -ne 0 ]]; then
  echo "Please run as root: sudo $0 <NEW_SIZE>  (e.g. sudo $0 150G)" >&2
  exit 1
fi

if [[ $# -ne 1 ]]; then
  echo "Usage: sudo $0 <NEW_SIZE>  (e.g. 80G, 150G)" >&2
  exit 1
fi

NEW_SIZE_STR="$1"
IMG="/srv/cloud.img"
MNT="/srv/cloud"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"

if [[ ! -f "$IMG" ]]; then
  echo "Error: $IMG not found." >&2
  exit 1
fi

NEW_BYTES="$(numfmt --from=iec "$NEW_SIZE_STR")"
CUR_BYTES="$(stat -c%s "$IMG")"

if (( NEW_BYTES == CUR_BYTES )); then
  echo "$IMG is already $(numfmt --to=iec-i --suffix=B "$CUR_BYTES"). Nothing to do."
  exit 0
fi

if (( NEW_BYTES > CUR_BYTES )); then
  DELTA=$(( NEW_BYTES - CUR_BYTES ))
  HOST_FREE="$(df -B1 --output=avail /srv | tail -n1 | tr -d ' ')"
  MIN_HOST_FREE=$(( 10 * 1024 * 1024 * 1024 )) # keep at least 10 GiB free on host root

  if (( HOST_FREE - DELTA < MIN_HOST_FREE )); then
    echo "Error: Growing by $(numfmt --to=iec-i --suffix=B "$DELTA") would leave less than 10 GiB free on the host root filesystem." >&2
    exit 1
  fi

  LOOPDEV="$(findmnt -n -o SOURCE "$MNT")"
  if [[ -z "$LOOPDEV" ]]; then
    echo "Error: $MNT is not mounted." >&2
    exit 1
  fi

  echo "Growing $IMG online from $(numfmt --to=iec-i --suffix=B "$CUR_BYTES") to $(numfmt --to=iec-i --suffix=B "$NEW_BYTES") ..."
  fallocate -l "$NEW_BYTES" "$IMG"
  losetup -c "$LOOPDEV"
  resize2fs "$LOOPDEV"
  echo "Done! New usage:"
  df -h "$MNT"
else
  # Shrinking requires unmounting
  USED_BYTES="$(df -B1 --output=used "$MNT" | tail -n1 | tr -d ' ')"
  MARGIN=$(( 2 * 1024 * 1024 * 1024 )) # 2 GiB safety margin
  if (( NEW_BYTES < USED_BYTES + MARGIN )); then
    echo "Error: Cannot shrink to $(numfmt --to=iec-i --suffix=B "$NEW_BYTES")." >&2
    echo "Current used space is $(numfmt --to=iec-i --suffix=B "$USED_BYTES") (+ 2 GiB safety margin required)." >&2
    exit 1
  fi

  NEW_K=$(( NEW_BYTES / 1024 ))
  echo "Shrinking $IMG from $(numfmt --to=iec-i --suffix=B "$CUR_BYTES") to $(numfmt --to=iec-i --suffix=B "$NEW_BYTES") ..."
  echo "Stopping Docker stack in $PROJECT_DIR ..."
  docker compose -f "$PROJECT_DIR/docker-compose.yml" stop

  echo "Unmounting $MNT ..."
  umount "$MNT"

  echo "Checking filesystem ..."
  e2fsck -f -p "$IMG" || true

  echo "Resizing ext4 filesystem ..."
  resize2fs "$IMG" "${NEW_K}K"

  echo "Truncating image file ..."
  truncate -s "$NEW_BYTES" "$IMG"

  echo "Remounting $MNT ..."
  mount "$MNT"

  echo "Starting Docker stack ..."
  docker compose -f "$PROJECT_DIR/docker-compose.yml" start

  echo "Done! New usage:"
  df -h "$MNT"
fi
