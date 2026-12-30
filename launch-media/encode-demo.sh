#!/usr/bin/env bash
set -euo pipefail

# Keep the historical entry point in sync with both walkthroughs.
cd "$(dirname "${BASH_SOURCE[0]}")/.."
exec node launch-media/capture-product.mjs videos
