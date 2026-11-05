#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
npm test
npm run test:dom
npm run test:documents
npm run test:c
go test ./...
