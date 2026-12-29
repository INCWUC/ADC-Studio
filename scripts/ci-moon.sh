#!/usr/bin/env bash
# Linux x86_64 GitHub runner only. Extract a pinned toolchain into a fresh
# temporary directory without replacing any existing MoonBit installation.
set -euo pipefail
: "${RUNNER_TEMP:?Use this script in GitHub Actions}"
: "${GITHUB_PATH:?Missing runner path file}"
sdk="$(mktemp -d "$RUNNER_TEMP/adc-moon.XXXXXXXX")"
cd "$sdk"
release='1.0.0-rc3%2B59b6157b9'
host='https://cli.moonbitlang.com'
curl --fail --silent --show-error --location --retry 3 "$host/binaries/$release/moonbit-linux-x86_64.tar.gz" -o tools.tgz
curl --fail --silent --show-error --location --retry 3 "$host/cores/core-$release.tar.gz" -o core.tgz
sha256sum -c <<'CHECKSUMS'
578dae6dfa7abb5d2a3e7c5072457daeacfeb0ae025623a987a576d43cc10e74  tools.tgz
29b5deb23d0deee17dfac59f71a68e74df41d5c6fc3a94a8029a50404c88c5e8  core.tgz
CHECKSUMS
tar -xzf tools.tgz
tar -xzf core.tgz -C lib
chmod +x bin/* bin/internal/tcc
ln -sfn moon bin/moonx
bin/moon -C lib/core bundle --warn-list -a --all
bin/moon -C lib/core bundle --warn-list -a --target wasm-gc --quiet
echo "$sdk/bin" >> "$GITHUB_PATH"
