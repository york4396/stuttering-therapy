#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
[[ -f "慢慢说.html" ]] || { echo '请先执行 npm run build'; exit 1; }
export LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8
cache="$PWD/.android-build"
mkdir -p "$cache"
if [[ -x /usr/libexec/java_home && ! -x "${JAVA_HOME:-}/bin/javac" ]]; then
  export JAVA_HOME="$(/usr/libexec/java_home -v17)"
fi
if [[ -n "${JAVA_HOME:-}" ]]; then export PATH="$JAVA_HOME/bin:$PATH"; fi
if [[ -z "${ANDROID_HOME:-}" && -d "$cache/sdk" ]]; then export ANDROID_HOME="$cache/sdk"; fi
tools="${ANDROID_HOME:?请设置 ANDROID_HOME}/build-tools/35.0.0"
gradle="$PWD/android/gradlew"
if [[ -x "$cache/gradle-8.13/bin/gradle" ]]; then gradle="$cache/gradle-8.13/bin/gradle"; fi

case "${1:-direct}" in
  direct)
    keydir="$HOME/.android/manmanshuo-local"
    [[ -x "${MANMAN_JDK25:-$cache/jdk25}/bin/javac" ]] || { echo '请将 MANMAN_JDK25 设置为 JDK 25 主目录，供直装版编译本地对话组件。'; exit 1; }
    task=assembleDirectRelease
    # A changed certificate would require an uninstall. Stop before generating
    # or copying a replacement if the original signing material is missing.
    [[ -s "$keydir/signing.p12" && -s "$keydir/pass" ]] || { echo '缺少原版签名，请恢复原签名备份。不要卸载手机版。'; exit 1; }
    ;;
  play)
    keydir="$HOME/.android/manmanshuo-play-upload"
    task=bundlePlayRelease
    ;;
  *) echo '用法：android/build.sh direct 或 android/build.sh play'; exit 1 ;;
esac

node scripts/offline-recognition.mjs
args=("$task")
if [[ "$task" == assembleDirectRelease ]]; then
  previous=0
  if [[ -f 慢慢说.apk ]]; then
    previous=$("$tools/aapt2" dump badging 慢慢说.apk | sed -n "s/^package: .*versionCode='\([0-9]*\)'.*/\1/p")
    [[ "$previous" =~ ^[0-9]+$ ]] || { echo '无法读取上一版 APK 版本号'; exit 1; }
  fi
  minimum=${DIRECT_MIN_VERSION:-1}
  [[ "$minimum" =~ ^[0-9]{1,9}$ ]] || { echo '无效的版本号'; exit 1; }
  if (( previous < minimum )); then previous=$minimum; fi
  args+=("-PdirectBuild=$((previous+1))")
fi
"$gradle" -p android --console=plain "${args[@]}"
work=$(mktemp -d "$cache/package.XXXXXX")
trap 'rm -rf "$work"' EXIT
umask 077
if [[ ! -d "$keydir" ]]; then
  mkdir -p -m 700 "$keydir"
  openssl rand -hex 32 > "$keydir/pass"
  keytool -genkeypair -alias manmanshuo -dname "CN=Manmanshuo" -validity 10000 -keyalg RSA -keysize 3072 \
    -keystore "$keydir/signing.p12" -storetype PKCS12 -storepass:file "$keydir/pass"
fi
[[ -f "$keydir/signing.p12" && -s "$keydir/pass" ]] || { echo '原签名文件不完整，请从安全备份恢复。'; exit 1; }

if [[ "$task" == bundlePlayRelease ]]; then
  jarsigner -keystore "$keydir/signing.p12" -storepass:file "$keydir/pass" \
    -signedjar "$work/signed.aab" android/build/outputs/bundle/playRelease/*-play-release.aab manmanshuo
  jarsigner -J-Duser.language=en -verify "$work/signed.aab" > "$work/verification"
  grep -F 'jar verified.' "$work/verification"
  if [[ -f "$cache/bundletool.jar" ]]; then
    java -jar "$cache/bundletool.jar" validate --bundle="$work/signed.aab"
  fi
  cp "$work/signed.aab" 慢慢说-Play.aab
  echo 'Google Play 上传包已生成：慢慢说-Play.aab'
else
  "$tools/apksigner" sign --ks "$keydir/signing.p12" --ks-pass "file:$keydir/pass" --v4-signing-enabled false \
    --out "$work/signed.apk" android/build/outputs/apk/direct/release/*-direct-release-unsigned.apk
  "$tools/apksigner" verify --print-certs "$work/signed.apk" > "$work/cert"
  grep -Fxq 'Signer #1 certificate SHA-256 digest: 7706eef362e46a4fa29c5b218ed41730af17e87a81398b8ffc0b8cf36e1e5119' "$work/cert" || {
    echo '签名与原版不一致，已停止更新。请保留手机上的旧版。'; exit 1;
  }
  "$tools/zipalign" -c 4 "$work/signed.apk"
  if [[ -f 慢慢说.apk ]]; then
    node android/upgrade-smoke.mjs 慢慢说.apk "$work/signed.apk"
  fi
  cp "$work/signed.apk" "${DIRECT_OUTPUT:-慢慢说.apk}"
fi
