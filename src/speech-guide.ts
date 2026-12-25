import './guide-calculator.css'
import { speechBudget } from './speech-budget'

const calculator = document.querySelector<HTMLFieldSetElement>('#speech-budget')
if (calculator) {
  const fields = [...calculator.querySelectorAll('input')]
  const result = calculator.querySelector('output')!
  const update = () => {
    const [minutes, speed, pauses] = fields.map(field => field.valueAsNumber)
    const words = speechBudget(minutes, speed, pauses)
    result.value = fields.every(field => field.validity.valid)
      ? words.toLocaleString('en') + (words === 1 ? ' word' : ' words')
      : 'Check the highlighted values.'
  }
  calculator.addEventListener('input', update)
  update()
}
