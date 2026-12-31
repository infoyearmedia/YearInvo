// Auto Print: per store + per device preference (printer is attached to
// one device, so this must NOT sync to other devices). Default OFF.
export const autoPrintKey = (storeOwnerId?: string | null): string =>
  `biz_auto_print_${storeOwnerId || 'device'}`;

export const isAutoPrintEnabled = (storeOwnerId?: string | null): boolean => {
  try {
    return localStorage.getItem(autoPrintKey(storeOwnerId)) === '1';
  } catch {
    return false;
  }
};

export const setAutoPrintEnabled = (storeOwnerId: string | null | undefined, on: boolean): void => {
  try {
    localStorage.setItem(autoPrintKey(storeOwnerId), on ? '1' : '0');
  } catch {
    // storage unavailable: preference simply does not persist
  }
};
