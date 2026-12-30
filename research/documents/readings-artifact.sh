#!/usr/bin/env bash
# Keeps the readings between two runs of the workflow, as an encrypted artifact: this repository is public and the
# forms have no licence. The password is derived from the Gemini key, so changing the key makes old artifacts unreadable.
#   readings-artifact.sh restore <folder>        fetches the newest one into the folder. Also for use on your own computer
#   readings-artifact.sh pack <folder> <file>    encrypts the folder
# Needs gh, signed in, GH_REPO and GOOGLE_GENERATIVE_AI_API_KEY.
set -euo pipefail
: "${GOOGLE_GENERATIVE_AI_API_KEY:?is missing}"
PASSWORD=$(printf 'confidence-readings:%s' "$GOOGLE_GENERATIVE_AI_API_KEY" | sha256sum | cut -d' ' -f1)
export PASSWORD
folder=$2
case "$1" in
  restore)
    id=$(gh api "repos/$GH_REPO/actions/artifacts?name=confidence-readings&per_page=100" \
      --jq '[.artifacts[] | select(.expired | not) | select(.workflow_run.head_repository_id == .workflow_run.repository_id)] | sort_by(.created_at) | last | .id // empty')
    mkdir -p "$folder"
    if [ -z "$id" ]; then echo "No earlier readings, starting from the beginning."; exit 0; fi
    work=$(mktemp -d)
    trap 'rm -rf "$work"' EXIT
    gh api "repos/$GH_REPO/actions/artifacts/$id/zip" > "$work/artifact.zip"
    unzip -q "$work/artifact.zip" -d "$work"
    openssl enc -d -aes-256-cbc -pbkdf2 -pass env:PASSWORD -in "$work/readings.enc" -out "$work/readings.tgz"
    tar -xzf "$work/readings.tgz" -C "$folder"
    echo "Continuing with the readings of artifact $id."
    ;;
  pack)
    tar -czf - -C "$folder" . | openssl enc -aes-256-cbc -pbkdf2 -salt -pass env:PASSWORD -out "$3"
    ;;
  *) echo "Usage: readings-artifact.sh restore <folder> | pack <folder> <file>" >&2; exit 1 ;;
esac
