export const DEFAULT_THEME_ID = 'cream'

export const THEMES = [
  {
    id: 'cream',
    name: 'Buttercream',
    tagline: 'Warm classic paper',
    themeColor: '#FAF6EC',
    swatches: ['#FAF6EC', '#FFE033', '#FFB26B', '#2B2118'],
  },
  {
    id: 'matcha',
    name: 'Matcha Sage',
    tagline: 'Fresh herb garden',
    themeColor: '#F1F6EF',
    swatches: ['#F1F6EF', '#AEE39B', '#72C49A', '#1E3024'],
  },
  {
    id: 'berry',
    name: 'Berry Rose',
    tagline: 'Soft blush bakery',
    themeColor: '#FCF2F5',
    swatches: ['#FCF2F5', '#FFACC2', '#F8A98E', '#381D27'],
  },
  {
    id: 'sky',
    name: 'Blueberry Sky',
    tagline: 'Crisp morning linen',
    themeColor: '#F0F6FC',
    swatches: ['#F0F6FC', '#9AD0FF', '#8EE2C9', '#19293E'],
  },
  {
    id: 'peach',
    name: 'Peach Sorbet',
    tagline: 'Sunny citrus kitchen',
    themeColor: '#FDF3EA',
    swatches: ['#FDF3EA', '#FFBE78', '#FFD966', '#362115'],
  },
  {
    id: 'lavender',
    name: 'Lavender Mist',
    tagline: 'Cozy lilac tea room',
    themeColor: '#F5F2FC',
    swatches: ['#F5F2FC', '#CBB6FF', '#F2B5D4', '#281E3A'],
  },
]

export function resolveTheme(themeId) {
  return THEMES.find((t) => t.id === themeId) || THEMES[0]
}
