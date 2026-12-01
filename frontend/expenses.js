export const expenseCategories = ['Transport', 'Stay', 'Food', 'Permits', 'Guide fees', 'Gear', 'Other']

export function toPaise(value) {
  if (!/^\d*(\.\d{0,2})?$/.test(value)) return NaN
  const [rupees, paise = ''] = value.split('.')
  return Number(rupees) * 100 + Number(paise.padEnd(2, '0'))
}

export const inr = new Intl.NumberFormat('en-IN', {
  style: 'currency', currency: 'INR', minimumFractionDigits: 0, maximumFractionDigits: 2,
})
export const money = paise => inr.format(paise / 100)

export function settleExpenses(members, expenses) {
  const balances = new Map(members.map(name => [name, 0]))
  const add = (name, amount) => balances.set(name, balances.get(name) + amount)

  for (const { payer, amount, people } of expenses) {
    add(payer, amount)
    const share = Math.floor(amount / people.length)
    const remainder = amount % people.length
    people.forEach((name, index) => add(name, -share - Number(index < remainder)))
  }

  const receivers = [...balances].filter(([, amount]) => amount > 0)
  const senders = [...balances].filter(([, amount]) => amount < 0)
  const payments = []
  let sender = 0
  let receiver = 0
  while (sender < senders.length && receiver < receivers.length) {
    const from = senders[sender]
    const to = receivers[receiver]
    const amount = Math.min(-from[1], to[1])
    payments.push({ from: from[0], to: to[0], amount })
    from[1] += amount
    to[1] -= amount
    if (from[1] === 0) sender++
    if (to[1] === 0) receiver++
  }
  return payments
}
