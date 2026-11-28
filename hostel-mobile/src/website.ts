const configuredUrl = process.env.EXPO_PUBLIC_HOSTEL_WEB_URL;

export function websiteOrigin(value: string | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || url.pathname !== '/') return null;
    return url.origin;
  } catch {
    return null;
  }
}

export const origin = websiteOrigin(configuredUrl);
export const roles = {
  admin: { title: 'Admin workspace', path: '/login' },
  student: { title: 'Student portal', path: '/student' },
} as const;
export type Role = keyof typeof roles;

export function workspaceUrl(role: Role, branch?: string): string | null {
  if (!origin) return null;
  const url = new URL(roles[role].path, origin);
  if (role === 'student' && branch && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(branch) && branch.length <= 100) {
    url.searchParams.set('branch', branch);
  }
  return url.href;
}

export function navigationTarget(value: string): 'internal' | 'external' | 'blocked' {
  if (value === 'about:blank') return 'internal';
  try {
    const url = new URL(value);
    if (url.username || url.password) return 'blocked';
    if (url.protocol === 'https:' && url.origin === origin) return 'internal';
    if (['https:', 'tel:', 'mailto:'].includes(url.protocol)) return 'external';
  } catch {
    return 'blocked';
  }
  return 'blocked';
}
