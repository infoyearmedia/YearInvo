import { useEffect, useState } from 'react';
import { useApp } from '../../context/AppContext';
import {
  fetchPlatformBrandingSettings,
  PlatformBrandingSettings,
} from '../../services/platformSettings';

/**
 * Site branding for the landing page: the Owner Panel's global
 * platform_settings branding when it is saved/readable, else the
 * local store settings / built-in defaults. (Anonymous reads of
 * the branding row need the platform_settings RLS policy to
 * allow id='branding'; until then this quietly falls back.)
 */
export function usePlatformBranding(): {
  siteBrandName: string;
  siteSubBrandName: string;
  siteLogoUrl: string | undefined;
} {
  const { settings, language } = useApp();
  const [branding, setBranding] = useState<PlatformBrandingSettings | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchPlatformBrandingSettings().then((saved) => {
      if (!cancelled && saved) setBranding(saved);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return {
    siteBrandName: branding?.siteBrandName || settings.siteBrandName || 'YearInvo',
    siteSubBrandName:
      branding?.siteSubBrandName ??
      (settings.siteSubBrandName !== undefined ? settings.siteSubBrandName : language === 'bn' ? 'Year Media-এর তৈরি' : 'by Year Media'),
    siteLogoUrl: branding?.siteLogoUrl || settings.siteLogoUrl,
  };
}
