#!/usr/bin/env bash
set -euo pipefail

if [[ $EUID -ne 0 ]]; then
  echo "Please run as root: sudo $0 [SIZE]" >&2
  exit 1
fi

SIZE="${1:-100G}"
IMG="/srv/cloud.img"
MNT="/srv/cloud"
OWNER_UID="${SUDO_UID:-1000}"
OWNER_GID="${SUDO_GID:-1000}"

if [[ -e "$IMG" ]]; then
  echo "Error: $IMG already exists. Aborting to avoid overwriting data." >&2
  exit 1
fi

mkdir -p /srv "$MNT"

echo "Allocating $SIZE image at $IMG ..."
fallocate -l "$SIZE" "$IMG"

echo "Formatting ext4 filesystem (0% reserved blocks) ..."
mkfs.ext4 -q -m 0 -L geraldo-cloud "$IMG"

if ! grep -qsE "^[^#]*[[:space:]]${MNT}[[:space:]]" /etc/fstab; then
  echo "Adding fstab entry for $MNT ..."
  echo "$IMG $MNT ext4 loop,defaults,noatime,nofail 0 2" >> /etc/fstab
fi

echo "Mounting $MNT ..."
mount "$MNT"

mkdir -p "$MNT/public" "$MNT/private" "$MNT/.hist"
chown -R "${OWNER_UID}:${OWNER_GID}" "$MNT"

echo "Done! Current usage:"
df -h "$MNT"
