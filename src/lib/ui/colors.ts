export const colors = {
  // Brand
  accent: '#FF9632',
  red: '#FF6E5A',
  blue: '#4141FF',
  yellow: '#FFD741',

  // Backgrounds — darkest to lightest
  background: '#131415',
  cardBackground: '#FFFFFF',
  cardBackgroundSecondary: '#1E1E1E',
  photoCardBackground: '#161718',
  cardGrayLight: '#F8F8F8',
  cardGrayPlaceholder: '#F5F5F5',

  // Borders
  border: '#2C2D2F',
  borderSubtle: '#222222',
  borderLight: '#E4E4E4',

  // Text
  text: '#FFFFFF',
  textDark: '#131415',
  textMuted: '#737373',
  textPlaceholder: '#666666',
  textGray: '#B7B7B7',

  // Icon
  iconMuted: '#88888A',
  iconLight: '#B9B9B9',
  iconGreen: '#83D841',

  // Semantic
  link: '#5B8AF5',
  error: '#FF6E5A',
  success: '#4CAF50',
  white: '#FFFFFF',

  // Divider
  divider: '#303030',
  dividerLight: '#979797',

  // FAB
  fabBackground: '#4A4A4A',

  // UI
  badge: '#FFFFFF99',
  modalOverlay: 'rgba(0,0,0,0.7)',
  photoControlScrim: 'rgba(19,20,21,0.4)',
  progressTrack: '#E0E0E0',
  radioEmpty: '#AAAAAA',
} as const;

export type AppColor = (typeof colors)[keyof typeof colors];
