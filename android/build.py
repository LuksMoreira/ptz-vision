"""Build without Gradle. Requires JDK 17 and Android SDK platform/build-tools 35.
Set JAVA_HOME, ANDROID_SDK_ROOT, PTZ_KEYSTORE, PTZ_STOREPASS, PTZ_KEY_ALIAS.
"""
from pathlib import Path
import os, subprocess, zipfile

ROOT = Path(__file__).resolve().parent
JAVA = Path(os.environ['JAVA_HOME']) / 'bin'
SDK = Path(os.environ['ANDROID_SDK_ROOT'])
TOOLS = SDK / 'build-tools' / '35.0.0'
ANDROID = SDK / 'platforms' / 'android-35' / 'android.jar'
BUILD = Path(os.environ.get('PTZ_BUILD_DIR', ROOT / 'build')).resolve()
BUILD.mkdir(parents=True, exist_ok=True)
for name in ['classes', 'dex']:
    (BUILD / name).mkdir(exist_ok=True)

def run(*args):
    subprocess.run([str(x) for x in args], check=True, cwd=ROOT)

run(TOOLS/'aapt2.exe', 'compile', '--dir', ROOT/'res', '-o', BUILD/'resources.zip')
run(TOOLS/'aapt2.exe', 'link', '-o', BUILD/'unsigned.apk', '-I', ANDROID,
    '--manifest', ROOT/'AndroidManifest.xml', '-A', ROOT/'assets', BUILD/'resources.zip')
run(JAVA/'javac.exe', '-encoding', 'UTF-8', '--release', '8',
    '-classpath', ANDROID, '-d', BUILD/'classes', *sorted((ROOT/'src').rglob('*.java')))
classes = sorted((BUILD/'classes').rglob('*.class'))
with zipfile.ZipFile(BUILD/'classes.jar', 'w') as jar:
    for entry in classes:
        jar.write(entry, entry.relative_to(BUILD/'classes').as_posix())
run(JAVA/'java.exe', '-cp', TOOLS/'lib/d8.jar', 'com.android.tools.r8.D8',
    '--lib', ANDROID, '--min-api', '26', '--output', BUILD/'dex', BUILD/'classes.jar')
with zipfile.ZipFile(BUILD/'unsigned.apk', 'a', zipfile.ZIP_DEFLATED) as apk:
    apk.write(BUILD/'dex/classes.dex', 'classes.dex')
run(TOOLS/'zipalign.exe', '-f', '-p', '4', BUILD/'unsigned.apk', BUILD/'aligned.apk')
output = Path(os.environ.get('PTZ_APK_OUTPUT', ROOT.parent/'PTZ-Vision-Android.apk')).resolve()
run(JAVA/'java.exe', '-jar', TOOLS/'lib/apksigner.jar', 'sign', '--ks', os.environ['PTZ_KEYSTORE'],
    '--ks-key-alias', os.environ.get('PTZ_KEY_ALIAS','ptzvision'), '--ks-pass', 'env:PTZ_STOREPASS',
    '--key-pass', 'env:PTZ_STOREPASS', '--out', output, BUILD/'aligned.apk')
run(JAVA/'java.exe', '-jar', TOOLS/'lib/apksigner.jar', 'verify', '--verbose', output)
run(TOOLS/'zipalign.exe', '-c', '-v', '4', output)
print('APK: '+str(output))
