import './guide-calculator.css'
import { quantity } from './i18n'

const calculator = document.querySelector<HTMLFieldSetElement>('#character-estimate')
if (calculator) {
  const input = (name: string) => calculator.querySelector<HTMLInputElement>('[name="' + name + '"]')!
  const select = (name: string) => calculator.querySelector<HTMLSelectElement>('[name="' + name + '"]')!
  const direction = select('direction')
  const words = input('words')
  const characters = input('characters')
  const letters = input('letters')
  const punctuation = input('punctuation')
  const spaces = select('spaces')
  const result = calculator.querySelector('output')!

  function update() {
    const reverse = direction.value === 'words'
    words.disabled = words.closest('label')!.hidden = reverse
    characters.disabled = characters.closest('label')!.hidden = !reverse
    const amount = reverse ? characters : words
    if (![amount, letters, punctuation].every(field => field.validity.valid)) {
      result.value = 'Check the highlighted fields.'
      return
    }
    const marks = punctuation.valueAsNumber || 0
    // Use hundredths to avoid rounding down exact fits in reverse mode.
    const gap = Number(spaces.value) * 100
    const perWord = Math.round(letters.valueAsNumber * 100) + gap
    if (reverse) {
      const available = characters.valueAsNumber - marks
      result.value = available < 0 ? 'Punctuation exceeds the character limit.'
        : quantity(Math.floor((available * 100 + gap) / perWord), 'word')
    } else {
      result.value = quantity(Math.round((words.valueAsNumber * perWord - gap) / 100) + marks, 'character')
    }
  }

  calculator.addEventListener('input', update)
  update()
}
