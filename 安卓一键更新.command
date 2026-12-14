#!/bin/zsh
cd "$(dirname "$0")" || exit 1
export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:/usr/local/opt/openjdk@17/bin:$PATH"
export LC_ALL=en_US.UTF-8 LANG=en_US.UTF-8
echo '开始前请先在手机上保存练习，保持手机解锁。整个过程不会上传记录。'
node scripts/android-usb.mjs
result=$?
read -r '?按回车键关闭此窗口。'
exit "$result"
