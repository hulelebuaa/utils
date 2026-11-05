#!/bin/bash
cd "$(dirname "$0")" || exit 1

case "$(uname -m)" in
  arm64) toolbox_binary="devbench-macos-arm64" ;;
  x86_64) toolbox_binary="devbench-macos-amd64" ;;
  *) printf 'Unsupported Mac architecture.\n'; exit 1 ;;
esac

if [ -x "./$toolbox_binary" ]; then
  exec "./$toolbox_binary" "$@"
elif [ -x "./release/$toolbox_binary" ]; then
  exec "./release/$toolbox_binary" "$@"
else
  printf 'DevBench backend is missing or is not executable.\n'
  printf 'Extract the complete macOS release package and try again.\n'
  exit 1
fi
