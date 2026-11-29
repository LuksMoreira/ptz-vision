"""Build with JDK 17, Android SDK 35 and Gradle 8.11.1. Signing secrets stay in env."""
from pathlib import Path
import os, shutil, subprocess

ROOT = Path(__file__).resolve().parent
gradle_home = os.environ.get('GRADLE_HOME')
gradle = str(Path(gradle_home)/'bin/gradle.bat') if gradle_home else shutil.which('gradle')
local = ROOT.parent.parent/'android-toolchain/gradle/gradle-8.11.1/bin/gradle.bat'
if not gradle and local.exists(): gradle = str(local)
if not gradle: raise SystemExit('Install Gradle 8.11.1 or set GRADLE_HOME.')
for name in ['JAVA_HOME','ANDROID_SDK_ROOT','PTZ_KEYSTORE','PTZ_STOREPASS']:
    if not os.environ.get(name): raise SystemExit('Missing environment variable: '+name)
subprocess.run([gradle, '--no-daemon', '--console=plain', 'assembleRelease'], cwd=ROOT, check=True)
apk = next((ROOT/'build/outputs/apk/release').glob('*-release.apk'))
output = Path(os.environ.get('PTZ_APK_OUTPUT', ROOT.parent/'PTZ-Vision-Android.apk')).resolve()
shutil.copy2(apk,output)
java = Path(os.environ['JAVA_HOME'])/'bin/java.exe'
tools = Path(os.environ['ANDROID_SDK_ROOT'])/'build-tools/35.0.0'
subprocess.run([str(java),'-jar',str(tools/'lib/apksigner.jar'),'verify','--verbose',str(output)],check=True)
subprocess.run([str(tools/'zipalign.exe'),'-c','4',str(output)],check=True)
print('APK: '+str(output))

