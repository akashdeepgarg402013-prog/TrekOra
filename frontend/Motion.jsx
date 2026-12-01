import { useEffect } from 'react'

export default function Motion() {
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const cards = [...document.querySelectorAll('.gateway, .product, .grid > article, .tool-grid > a')]
    const observer = new IntersectionObserver(entries => entries.forEach(entry => {
      if (entry.isIntersecting) { entry.target.classList.add('revealed'); observer.unobserve(entry.target) }
    }), { threshold: .08 })
    cards.forEach((card, i) => { card.classList.add('reveal'); card.style.setProperty('--delay', `${i % 4 * 65}ms`); observer.observe(card) })
    const move = e => {
      if (!matchMedia('(hover: hover) and (pointer: fine)').matches) return
      const card = e.currentTarget, r = card.getBoundingClientRect()
      card.style.setProperty('--rx', `${-(e.clientY-r.top-r.height/2)/r.height*5}deg`)
      card.style.setProperty('--ry', `${(e.clientX-r.left-r.width/2)/r.width*5}deg`)
    }
    const reset = e => { e.currentTarget.style.setProperty('--rx','0deg'); e.currentTarget.style.setProperty('--ry','0deg') }
    cards.forEach(card=>{card.addEventListener('pointermove',move);card.addEventListener('pointerleave',reset)})
    return ()=>{observer.disconnect();cards.forEach(card=>{card.removeEventListener('pointermove',move);card.removeEventListener('pointerleave',reset);card.classList.remove('reveal')})}
  }, [])
  return null
}
