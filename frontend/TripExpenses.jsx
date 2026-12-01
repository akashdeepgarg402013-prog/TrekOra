import React, { useState } from 'react'
import { useAccountRecord, RecordNotice } from './AccountRecord.jsx'
import { expenseCategories, money, settleExpenses, toPaise } from './expenses.js'

const initialTrip = { members: ['You'], budget: {}, expenses: [] }

export default function TripExpenses({ treks }) {
  const requested = new URLSearchParams(location.search).get('trek')
  const [trip, setTrip] = useState(() => treks.some(trek => trek.slug === requested) ? requested : 'general')
  function changeTrip(event) {
    const next = event.target.value
    history.replaceState(null, '', next === 'general' ? location.pathname : '?trek=' + next)
    setTrip(next)
  }
  return <section className="expense-page" aria-labelledby="expense-title">
    <div className="section-top">
      <div><h2 id="expense-title">Trip expenses</h2><p>Plan a budget, log shared costs, and see who owes whom. Saved to your account.</p></div>
      <label className="expense-field">Trip
        <select value={trip} onChange={changeTrip}>
          <option value="general">General trip</option>
          {treks.map(trek => <option key={trek.slug} value={trek.slug}>{trek.name}</option>)}
        </select>
      </label>
    </div>
    <ExpenseLedger key={trip} trip={trip} />
  </section>
}

function ExpenseLedger({ trip }) {
  const storageKey = 'trackora-expenses-' + trip
  const record = useAccountRecord(storageKey, initialTrip)
  const data = record.value
  const [memberError, setMemberError] = useState('')
  const [expenseError, setExpenseError] = useState('')
  const { members, budget, expenses } = data
  const planned = Object.values(budget).reduce((sum, value) => sum + toPaise(value), 0)
  const spent = expenses.reduce((sum, item) => sum + item.amount, 0)
  const payments = settleExpenses(members, expenses)
  const used = new Set(expenses.flatMap(item => [item.payer, ...item.people]))

  function save(change) {
    const next = { ...data, ...change }
    record.store.update(next)
  }

  function addMember(event) {
    event.preventDefault()
    const form = event.currentTarget
    const name = new FormData(form).get('name').trim()
    if (!name || members.some(member => member.toLowerCase() === name.toLowerCase())) {
      setMemberError('Enter a different name for this person.')
      return
    }
    save({ members: [...members, name] })
    setMemberError('')
    form.reset()
  }

  function addExpense(event) {
    event.preventDefault()
    const form = event.currentTarget
    const fields = new FormData(form)
    const label = fields.get('label').trim()
    const people = fields.getAll('people')
    const amount = toPaise(fields.get('amount'))
    if (!label || !people.length || !Number.isSafeInteger(amount) || amount < 1) {
      setExpenseError('Enter a description and a positive amount, and select at least one person.')
      return
    }
    save({ expenses: [...expenses, {
      id: crypto.randomUUID(), label, amount, people,
      payer: fields.get('payer'), category: fields.get('category'),
    }] })
    setExpenseError('')
    form.reset()
  }

  return <>
    <RecordNotice record={record} label="trip expenses" />
    {record.loaded && <fieldset className="ledger-fields" disabled={!record.editable}>
    <dl className="trek-facts expense-summary" aria-live="polite">
      <div><dt>Estimated total</dt><dd>{money(planned)}</dd></div>
      <div><dt>Estimate per person</dt><dd>{money(Math.round(planned / members.length))}</dd></div>
      <div><dt>Actual spending</dt><dd>{money(spent)}</dd></div>
      <div><dt>{spent > planned ? 'Over budget' : 'Budget remaining'}</dt><dd>{money(Math.abs(planned - spent))}</dd></div>
    </dl>

    <div className="expense-grid">
      <section className="guide-panel expense-panel">
        <h3>Budget estimate</h3>
        <p>Enter estimated totals for the whole group.</p>
        <div className="budget-fields">
          {expenseCategories.map(category => <label className="expense-field" key={category}>{category}
            <input type="number" inputMode="decimal" min="0" max="10000000" step="0.01" placeholder="₹0" value={budget[category] ?? ''} onChange={event => {
              const value = event.target.value
              if (/^\d{0,8}(\.\d{0,2})?$/.test(value) && Number(value) <= 10000000) save({ budget: { ...budget, [category]: value } })
            }} />
          </label>)}
        </div>
      </section>

      <section className="guide-panel expense-panel">
        <h3>Group members</h3>
        <form className="expense-member-form" onSubmit={addMember}>
          <label className="expense-field">Name<input name="name" maxLength="40" required /></label>
          <button className="button outline">Add person</button>
        </form>
        {memberError && <p role="alert">{memberError}</p>}
        <ul className="expense-members">{members.map(name => <li key={name}>
          <span>{name}</span>
          {name !== 'You' && !used.has(name) && <button className="save" aria-label={'Remove ' + name} onClick={() => save({ members: members.filter(member => member !== name) })}>Remove</button>}
        </li>)}</ul>
      </section>

      <section className="guide-panel expense-panel">
        <h3>Log an expense</h3>
        <form className="expense-form" onSubmit={addExpense}>
          <label className="expense-field">Description<input name="label" maxLength="80" required placeholder="e.g. Shared cab" /></label>
          <label className="expense-field">Amount (₹)<input name="amount" type="number" min="0.01" max="10000000" step="0.01" inputMode="decimal" required /></label>
          <label className="expense-field">Category<select name="category">{expenseCategories.map(item => <option key={item}>{item}</option>)}</select></label>
          <label className="expense-field">Paid by<select name="payer">{members.map(name => <option key={name}>{name}</option>)}</select></label>
          <fieldset>
            <legend>Split equally among</legend>
            <div className="expense-people">{members.map(name => <label key={name}><input type="checkbox" name="people" value={name} defaultChecked />{name}</label>)}</div>
          </fieldset>
          {expenseError && <p role="alert">{expenseError}</p>}
          <button className="button store-add">Add expense</button>
        </form>
      </section>

      <section className="guide-panel expense-panel">
        <h3>Who owes whom</h3>
        {payments.length ? <ul className="expense-rows">{payments.map(({ from, to, amount }) =>
          <li key={JSON.stringify([from, to])}><span><strong>{from}</strong> pays <strong>{to}</strong></span><strong>{money(amount)}</strong></li>
        )}</ul> : <p>{expenses.length ? 'No group payments are due.' : 'Add an expense to see the settlement summary.'}</p>}
      </section>
    </div>

    <section className="guide-panel expense-panel expense-log">
      <h3>Expense log</h3>
      {expenses.length ? <ul className="expense-rows">{[...expenses].reverse().map(item =>
        <li key={item.id}>
          <div><strong>{item.label}</strong><small>{item.category} · Paid by {item.payer} · Split among {item.people.join(', ')}</small></div>
          <div className="expense-row-actions"><strong>{money(item.amount)}</strong><button className="save" aria-label={'Remove expense ' + item.label} onClick={() => save({ expenses: expenses.filter(expense => expense.id !== item.id) })}>Remove</button></div>
        </li>
      )}</ul> : <p>No expenses logged yet.</p>}
    </section>
    </fieldset>}
  </>
}
