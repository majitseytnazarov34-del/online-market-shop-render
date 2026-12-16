export type ThemeMode = 'dark' | 'light';
export type ResolvedTheme = 'dark' | 'light';

export interface ThemeRouteContext {
  pathname: string;
  search?: string;
  isAuthenticatedAdminView?: boolean;
  isSecretLoginOpen?: boolean;
  isPreviewMode?: boolean;
}

/**
 * Determines whether the current route/view is a special portal (admin / partner / vendor-apply) with
 * the manual theme switcher. Public storefront views use the page mode set in admin instead
 * (product / stream landing mode, default 'dark'); the visitor's OS `prefers-color-scheme` is never used.
 */
export function isSpecialPortalPath(pathname: string, search = ''): boolean {
  const cleanPath = (pathname || '/').trim();
  const cleanSearch = (search || '').trim();

  if (
    cleanPath === '/admin' ||
    cleanPath.startsWith('/admin/') ||
    cleanPath === '/partner' ||
    cleanPath.startsWith('/partner/') ||
    cleanPath === '/vendor-apply' ||
    cleanPath.startsWith('/vendor-apply/')
  ) {
    return true;
  }

  try {
    const params = new URLSearchParams(cleanSearch.startsWith('?') ? cleanSearch.slice(1) : cleanSearch);
    if (params.get('admin') === 'true') {
      return true;
    }
  } catch {
    if (cleanSearch.includes('admin=true')) {
      return true;
    }
  }

  return false;
}

export function shouldFollowDeviceSystemTheme(ctx: ThemeRouteContext): boolean {
  if (ctx.isPreviewMode) return false;
  if (ctx.isAuthenticatedAdminView) return false;
  if (ctx.isSecretLoginOpen) return false;

  const cleanPath = (ctx.pathname || '/').trim();
  if (cleanPath === '/partner' || cleanPath.startsWith('/partner/')) return false;
  if (cleanPath === '/vendor-apply' || cleanPath.startsWith('/vendor-apply/')) return false;

  return true;
}

/**
 * followSystemTheme = public page → `systemTheme` here is the public page mode (product / stream
 * manual mode or 'dark'), not the device's OS mode.
 */
export function resolveEffectiveTheme(params: {
  followSystemTheme: boolean;
  systemTheme: ResolvedTheme;
  manualThemeMode: ThemeMode;
}): ResolvedTheme {
  if (params.followSystemTheme) {
    return params.systemTheme === 'light' ? 'light' : 'dark';
  }
  return params.manualThemeMode === 'light' ? 'light' : 'dark';
}
