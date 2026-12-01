// Scale the drawing buffer independently of the DOM so text stays sharp.
export const qualityPresets = {
  low: { label: 'Low', scale: .8, maxRatio: .8, density: .5, fps: 30, filtering: 2 },
  high: { label: 'High', scale: 1, maxRatio: 1.65, density: .8, fps: 60, filtering: 4 },
  ultra: { label: 'Ultra High', scale: 1.5, maxRatio: 2, density: 1, fps: 60, filtering: 8 },
}
export const defaultQuality = 'low'
