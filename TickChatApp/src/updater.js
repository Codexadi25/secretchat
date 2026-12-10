import Constants from 'expo-constants';
import { Linking } from 'react-native';

const GITHUB_PKG_URL =
  'https://raw.githubusercontent.com/Codexadi25/secretchat/main/TickChatApp/package.json';
const GITHUB_RELEASES_URL =
  'https://api.github.com/repos/Codexadi25/secretchat/releases/latest';
const GITHUB_REPO_URL =
  'https://github.com/Codexadi25/secretchat/tree/main/TickChatApp';

export function getCurrentVersion() {
  return Constants.expoConfig?.version || '1.0.0';
}

export function compareVersions(a = '0.0.0', b = '0.0.0') {
  const pa = String(a).replace(/^v/i, '').split('.').map(n => parseInt(n, 10) || 0);
  const pb = String(b).replace(/^v/i, '').split('.').map(n => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const diff = (pa[i] || 0) - (pb[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

export async function checkForAppUpdate() {
  const currentVersion = getCurrentVersion();

  // 1. Try Expo OTA update in standalone/production builds
  try {
    const Updates = await import('expo-updates');
    if (Updates?.isEnabled && !__DEV__) {
      const check = await Updates.checkForUpdateAsync();
      if (check.isAvailable) {
        await Updates.fetchUpdateAsync();
        return {
          available: true,
          isOta: true,
          currentVersion,
          latestVersion: currentVersion,
          notes: 'A new patch has been downloaded and is ready to install.',
          applyUpdate: () => Updates.reloadAsync(),
        };
      }
    }
  } catch {
    // expo-updates is unavailable in Expo Go; fall back to GitHub version check
  }

  // 2. Check GitHub TickChatApp/package.json & latest release
  try {
    const pkgRes = await fetch(GITHUB_PKG_URL, { cache: 'no-store' });
    if (!pkgRes.ok) return { available: false, currentVersion };
    const pkg = await pkgRes.json();
    const latestVersion = pkg?.version || currentVersion;

    if (compareVersions(latestVersion, currentVersion) > 0) {
      let downloadUrl = GITHUB_REPO_URL;
      let notes = `New version v${latestVersion} is available on GitHub.`;
      try {
        const relRes = await fetch(GITHUB_RELEASES_URL, { cache: 'no-store' });
        if (relRes.ok) {
          const rel = await relRes.json();
          const apk = rel?.assets?.find(a => /\.apk$/i.test(a.name || ''));
          downloadUrl = apk?.browser_download_url || rel?.html_url || GITHUB_REPO_URL;
          if (rel?.body) notes = rel.body.slice(0, 220);
        }
      } catch {
        // Use repo URL fallback
      }

      return {
        available: true,
        isOta: false,
        currentVersion,
        latestVersion,
        notes,
        downloadUrl,
        applyUpdate: () => Linking.openURL(downloadUrl),
      };
    }
  } catch {
    // Ignore offline/network errors during background update check
  }

  return { available: false, currentVersion };
}
