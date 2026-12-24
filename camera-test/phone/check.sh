#!/bin/sh
# Runs the short version of the test on an emulator with its pretend camera.
set -x
P=app.nearo.cameratest
adb install -r "$1"
adb shell pm grant $P android.permission.CAMERA
adb logcat -c
adb shell am start -n $P/.MainActivity --es fast 1
sleep 32
adb exec-out screencap -p > test-output/phone-middle.png
for i in $(seq 1 40); do adb logcat -d -s cameratest:I | grep RESULT && break; sleep 3; done
adb exec-out screencap -p > test-output/phone-end.png
adb logcat -d | grep -E "cameratest|chromium.*(ERROR|CONSOLE)|AndroidRuntime" | tail -30
adb logcat -d -s cameratest:I | grep -q "測完了"
