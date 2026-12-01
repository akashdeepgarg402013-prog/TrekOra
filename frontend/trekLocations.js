import { treks } from './treks.js'

const guidePins = {
  kedarkantha: [[31.02253, 78.17190], 'Summit', 'https://en.wikipedia.org/wiki/Kedarkantha'],
  'hampta-pass': [[32.26988, 77.34736], 'Mountain pass', 'https://www.openstreetmap.org/node/928457926'],
  'valley-of-flowers': [[30.73333, 79.63333], 'National park', 'https://whc.unesco.org/en/list/335/maps/'],
}

export const trekLocations = [
  ...treks.map(trek => {
    const [coordinates, pin, source] = guidePins[trek.slug]
    return { ...trek, states: [trek.region], coordinates, pin, source, guide: '/treks/' + trek.slug + '/' }
  }),
  { name: 'Sandakphu', image: 'sandakphu', states: ['West Bengal'], coordinates: [27.10, 88.00], pin: 'Peak', tagline: 'A trek along the Singalila Ridge near the India–Nepal border.', source: 'https://en.wikipedia.org/wiki/Sandakphu' },
  { name: 'Dzongri Trek', image: 'dzongri', states: ['Sikkim'], coordinates: [27.38076, 88.22019], pin: 'Yuksom trailhead', tagline: 'A Himalayan trek starting in Yuksom, West Sikkim.', source: 'https://www.moef.gov.in/storage/tender/1722851222.pdf' },
  { name: 'Dzukou Valley', image: 'dzukou', states: ['Nagaland', 'Manipur'], coordinates: [25.55333, 94.06707], pin: 'Valley', tagline: 'A high valley on the Nagaland–Manipur border.', source: 'https://indiacinehub.gov.in/location/dzukou-valley' },
  { name: 'Kalsubai', image: 'kalsubai', states: ['Maharashtra'], coordinates: [19.60111, 73.70917], pin: 'Peak', tagline: 'A summit hike in the Sahyadri range.', source: 'https://ahilyanagar.maharashtra.gov.in/en/tourist-place/kalsubai-mountain/' },
  { name: 'Tadiandamol', image: 'tadiandamol', states: ['Karnataka'], coordinates: [12.21667, 75.66667], pin: 'Peak', tagline: 'A Western Ghats trek above the hills of Kodagu.', source: 'https://karnatakatourism.org/en/experiences/tadiandamol-trek-experience/' },
  { name: 'Chembra Peak', image: 'chembra', states: ['Kerala'], coordinates: [11.51222, 76.08944], pin: 'Peak', tagline: 'A Wayanad trek surrounded by tea plantations and rolling hills.', source: 'https://www.keralatourism.org/faq/whats-in-store-for-adventure-enthusiasts-looking-for-trekking-opportunities-in-western-ghats' },
]
