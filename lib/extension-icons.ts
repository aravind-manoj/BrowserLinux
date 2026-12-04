export type ColorScheme = 'dark' | 'light';

export function extensionIcons(theme: ColorScheme) {
  const directory = theme === 'dark' ? 'icon' : 'icon/light';
  return {
    16: directory + '/16.png',
    32: directory + '/32.png',
    48: directory + '/48.png',
    128: directory + '/128.png',
  };
}
