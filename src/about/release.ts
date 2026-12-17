export const REPO = "https://github.com/Roj2/gallery";

export type GithubRelease = { tag_name: string; assets: { name: string }[] };

const parts = (v: string) => v.replace(/^v/, "").split(".").map(Number);

export function isNewer(candidate: string, current: string) {
  const [a, b] = [parts(candidate), parts(current)];
  const i = a.findIndex((n, k) => n !== b[k]);
  return i >= 0 && a[i] > b[i];
}

/** The APK to offer on Android, or null. A release is published before its APK is built. */
export function newerApk(release: GithubRelease, current: string) {
  const apk = release.assets.find((a) => a.name.endsWith("-arm64.apk"));
  if (!apk || !isNewer(release.tag_name, current)) return null;
  return {
    version: release.tag_name.replace(/^v/, ""),
    url: `${REPO}/releases/download/${encodeURIComponent(release.tag_name)}/${encodeURIComponent(apk.name)}`,
  };
}
