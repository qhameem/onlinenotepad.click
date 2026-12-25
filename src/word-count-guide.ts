import './guide-calculator.css'
import { countWords } from './text-tools'
import { quantity } from './i18n'

const counter = document.querySelector<HTMLFieldSetElement>('#mini-counter')
if (counter) {
  const text = counter.querySelector('textarea')!
  const goal = counter.querySelector('input')!
  const result = counter.querySelector('output')!
  const clear = counter.querySelector('button')!

  function update() {
    const count = countWords(text.value)
    const remaining = goal.valueAsNumber - count
    let status = ''
    if (!goal.validity.valid) status = 'Enter a positive whole number.'
    else if (goal.value) {
      if (remaining === 0) status = 'Goal reached'
      else status = quantity(Math.abs(remaining), 'word') + (remaining > 0 ? ' remaining' : ' above goal')
    }
    result.value = quantity(count, 'word') + (status ? ' · ' + status : '')
    clear.disabled = !text.value
  }

  counter.addEventListener('input', update)
  clear.addEventListener('click', () => {
    text.value = ''
    update()
    text.focus()
  })
  update()
}
