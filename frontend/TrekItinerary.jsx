import React from 'react'

const stopsByTrek = {
  kedarkantha: [
    ['Sankri', 'Trailhead'],
    ['Juda Ka Talab', 'Lake camp'],
    ['Kedarkantha Base Camp', 'Overnight camp'],
    ['Kedarkantha Summit', 'Summit'],
    ['Hargaon', 'Descent camp'],
    ['Sankri', 'Finish'],
  ],
  'hampta-pass': [
    ['Jobra', 'Trailhead'],
    ['Jwara', 'Valley camp'],
    ['Balu Ka Ghera', 'Camp below the pass'],
    ['Hampta Pass', 'High pass'],
    ['Shea Goru', 'Camp on the Lahaul side'],
    ['Chhatru', 'Finish'],
  ],
  'valley-of-flowers': [
    ['Govindghat', 'Trailhead'],
    ['Ghangaria', 'Overnight base'],
    ['Valley of Flowers', 'National park'],
    ['Ghangaria', 'Return to base'],
    ['Govindghat', 'Finish'],
  ],
}

export default function TrekItinerary({ trek }) {
  const stops = stopsByTrek[trek.slug]
  const points = stops.map((_, index) => [index % 2 === 0 ? 62 : 106, 109 + index * 52.5])
  const path = points.map(([x, y], index) => {
    if (!index) return 'M ' + x + ' ' + y
    const [previousX, previousY] = points[index - 1]
    return 'C ' + previousX + ' ' + (previousY + 30) + ', ' + x + ' ' + (y - 30) + ', ' + x + ' ' + y
  }).join(' ')

  return <figure className="trek-itinerary-art">
    <svg viewBox="0 0 440 440" role="img" aria-labelledby="itinerary-art-title itinerary-art-description">
      <title id="itinerary-art-title">{trek.name} illustrated itinerary</title>
      <desc id="itinerary-art-description">{stops.map(([name, kind]) => name + ', ' + kind).join('. ')}</desc>
      <rect width="440" height="440" fill="#E9EFE3" />
      <image href="/itinerary-paper.webp" width="440" height="440" preserveAspectRatio="xMidYMid slice" />
      <rect x="8" y="8" width="424" height="424" rx="8" fill="none" stroke="#AABDA6" />
      <text x="31" y="36" className="itinerary-region">{trek.region.toUpperCase()} · WALKING ITINERARY</text>
      <text x="30" y="68" className="itinerary-title">{trek.name}</text>
      <path d={path} fill="none" stroke="#FAFAF2" strokeWidth="7" strokeLinecap="round" />
      <path d={path} fill="none" stroke="#244D3B" strokeWidth="3" strokeLinecap="round" />
      {stops.map(([name, kind], index) => {
        const [x, y] = points[index]
        return <g key={name + kind}>
          <rect x={x - 4} y={y - 4} width="8" height="8" fill="#FAFAF2" stroke="#244D3B" strokeWidth="1.7" transform={`rotate(45 ${x} ${y})`} />
          <text x={x + 18} y={y + 3} className="itinerary-stop">{name}</text>
          <text x={x + 18} y={y + 20} className="itinerary-stop-type">{kind}</text>
        </g>
      })}
      <rect x="27" y="407" width="190" height="20" rx="4" fill="#E9EFE3" />
      <text x="32" y="420" className="itinerary-note">Illustrated stop order · Not to scale</text>
    </svg>
  </figure>
}
