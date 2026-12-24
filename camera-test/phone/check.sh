#!/bin/sh
# Runs the short version of the test on an emulator with its pretend camera.
# Usage: check.sh <apk> <fast | fast-plain>
P=app.nearo.cameratest
A="timeout 25 adb"
$A install -r "$1"
$A shell pm grant $P android.permission.CAMERA
$A logcat -c
$A shell am start -n $P/.MainActivity --es fast "$2"
for i in $(seq 1 30); do
  sleep 4
  $A logcat -d -s cameratest:I > /tmp/said.txt
  [ "$i" = 6 ] && $A exec-out screencap -p > test-output/phone-middle.png
  grep RESULT /tmp/said.txt && break
done
$A exec-out screencap -p > test-output/phone-end.png
$A logcat -d | grep -E "cameratest|chromium|AndroidRuntime|lowmemorykiller" | tail -40
grep -q "測完了" /tmp/said.txt
