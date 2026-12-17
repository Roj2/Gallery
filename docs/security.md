# Security

Gallery can read, change and delete your photos, so it is kept small: no accounts, no server,
and no uploads. To report a problem, see [SECURITY.md](../SECURITY.md).

## 1. What it can reach

- **Your files.** It reads the folders you open, and only changes a file when you save, rename,
  delete or restore it. Android needs **All files access** for that, so the app waits for you to
  grant it.
- **The internet.** Only to ask GitHub whether there is a new version. Windows also downloads it;
  on Android your browser does, so Gallery does not need permission to install apps.

## 2. What its window can do

- A Content-Security-Policy only lets the window run Gallery's own scripts, so text or a file
  name cannot bring in a script from somewhere else. It can only connect to GitHub's API.
- The only links it can open in your browser are Gallery's own GitHub pages and downloads, and
  the author's website.
- The window can only call the commands Gallery defines, plus the few Tauri features listed in
  `src-tauri/capabilities/`.
- The window can display any image file on the PC, not only opened folders, because photos can
  be anywhere. This is why the script rule above matters.

## 3. Deleting

- Delete moves a photo to Gallery's Trash. Only Trash deletes for good, and it asks first.
- Restoring never replaces another photo: it picks a free name instead.

## 4. Updates

- Every Windows update is signed with Gallery's own key. The app refuses one whose signature
  does not match the public key built into it.
- Every APK is signed with one permanent key, and Android refuses an update signed by another.
  `scripts/sign-apk.sh` checks the result against `scripts/signing-cert.sha256`.
- The private keys are never in the repository. GitHub holds them as encrypted secrets, which
  pull requests from forks cannot read.
- The Windows installers have no code-signing certificate, so Windows shows "Unknown publisher".
  Download them only from this repository's releases.

## 5. Releases and checks

- A release stops before building if its tag does not match the app's version, a test fails, or
  a signing key is missing.
- Every push that changes code runs the tests and checks the npm and Rust packages for
  known vulnerabilities.
