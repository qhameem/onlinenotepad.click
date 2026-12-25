import './guide-calculator.css'

const calculator = document.querySelector<HTMLFieldSetElement>('#paragraph-count')
if (calculator) {
  const total = calculator.querySelector<HTMLInputElement>('[name="words"]')!
  const length = calculator.querySelector<HTMLInputElement>('[name="length"]')!
  const result = calculator.querySelector('output')!
  const update = () => {
    if (!total.validity.valid || !length.validity.valid) {
      result.value = 'Enter whole numbers from 1 to 1,000,000.'
      return
    }
    const count = Math.ceil(total.valueAsNumber / length.valueAsNumber)
    result.value = count === 1 ? '1 paragraph' : count.toLocaleString('en') + ' paragraphs'
  }
  calculator.addEventListener('input', update)
  update()
}
