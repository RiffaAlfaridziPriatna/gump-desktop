#!/usr/bin/env python3
"""Validate a signed Gump archive before any App Store Connect upload."""

import os
from pathlib import Path
import plistlib
import re
import stat
import subprocess
import sys
from xml.parsers.expat import ExpatError


def require(condition, message):
    if not condition:
        raise ValueError(message)


def verify_archive(archive):
    app = archive / "Products/Applications/GUMP - Cull Your Photos.app"
    require(app.is_dir(), "App Store archive is missing the Gump application.")
    contents = app / "Contents"
    with (contents / "Info.plist").open("rb") as source:
        info = plistlib.load(source)
    require(isinstance(info, dict), "Archive Info.plist must contain a dictionary.")
    require(info.get("CFBundleIdentifier") == "com.gump.cullyourphotos", "Archive Bundle ID does not match Gump.")
    require(info.get("GUMPAppBuildId") == "prod", "Archive must contain a production JS/native identity.")
    require(info.get("CFBundleExecutable") == "GumpDesktop", "Archive executable does not match Gump.")
    require(info.get("LSApplicationCategoryType") == "public.app-category.photography", "Archive App Store category must be Photography.")
    require(info.get("CFBundleShortVersionString") == os.environ.get("APPSTORE_EXPECTED_VERSION"), "Archive marketing version does not match VERSION.macos.")
    require(re.fullmatch(r"[1-9][0-9]{0,3}(?:\.[0-9]{1,2}){0,2}", str(info.get("CFBundleVersion", ""))), "Archive build number is invalid.")
    require(not any(key.startswith("SU") for key in info), "Sparkle settings remain in the archive Info.plist.")
    require((contents / "Resources/main.jsbundle").is_file(), "Production JS bundle is missing.")
    require(any(model.is_file() for model in (contents / "Resources").rglob("*.onnx")), "Native analysis model resources are missing.")
    require(any(font.is_file() for font in (contents / "Resources").rglob("*.ttf")), "Application font resources are missing.")

    for entry in app.rglob("*"):
        updater = entry.name.lower() in {"sparkle.framework", "sparkle", "downloader.xpc", "installer.xpc", "installerlauncher.xpc", "updater.app", "autoupdate"}
        require(not updater, "Sparkle framework/helper remains in the archive.")
        mode = entry.lstat().st_mode
        if not stat.S_ISLNK(mode):
            require(
                bool(mode & stat.S_IROTH),
                f"Archive entry is not world-readable (will fail App Store .pkg validation): {entry.relative_to(app)}",
            )

    subprocess.run(["codesign", "--verify", "--deep", "--strict", str(app)], check=True, capture_output=True)
    signed = subprocess.run(["codesign", "-d", "--entitlements", ":-", str(app)], check=True, capture_output=True)
    entitlements = plistlib.loads(signed.stdout)
    require(isinstance(entitlements, dict), "Signed entitlements must contain a dictionary.")
    require(entitlements.get("com.apple.security.app-sandbox") is True, "App Store archive must enable App Sandbox.")
    for capability in ("com.apple.security.files.user-selected.read-write", "com.apple.security.network.client"):
        require(entitlements.get(capability) is True, "Required file/network sandbox access is missing.")
    require(entitlements.get("com.apple.security.files.downloads.read-write") is not True, "App Store archive must not request the unused Downloads entitlement.")
    identity = subprocess.run(["codesign", "-dv", str(app)], check=True, capture_output=True, text=True).stderr
    require(re.search(r"^TeamIdentifier=FWQ2YTUNN4$", identity, re.MULTILINE), "Archive is not signed for the Gump company team.")
    require(entitlements.get("com.apple.developer.team-identifier") in (None, "FWQ2YTUNN4"), "Archive team entitlement does not match its signature.")
    require(not any("-spks" in str(value) or "-spki" in str(value) for value in entitlements.values()), "Sparkle sandbox exceptions remain in the archive.")

    executable = contents / "MacOS" / info["CFBundleExecutable"]
    linkage = subprocess.run(["otool", "-L", str(executable)], check=True, capture_output=True, text=True).stdout
    require("sparkle" not in linkage.lower(), "Archive executable still links Sparkle.")
    print("App Store archive verified: production identity, signing, sandbox, resources and no Sparkle.")


if __name__ == "__main__":
    try:
        require(len(sys.argv) == 2, "Usage: verify-macos-appstore.py <archive.xcarchive>")
        verify_archive(Path(sys.argv[1]))
    except (OSError, ValueError, KeyError, ExpatError, plistlib.InvalidFileException, subprocess.CalledProcessError) as error:
        print(f"App Store archive validation failed: {error}", file=sys.stderr)
        sys.exit(1)
