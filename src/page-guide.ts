import './guide-calculator.css'

const calculator = document.querySelector<HTMLFieldSetElement>('#page-estimate')
if (calculator) {
  const direction = calculator.querySelector<HTMLSelectElement>('#direction')!
  const spacing = calculator.querySelector<HTMLSelectElement>('#spacing')!
  const pages = calculator.querySelector<HTMLInputElement>('#pages')!
  const words = calculator.querySelector<HTMLInputElement>('#words')!
  const custom = calculator.querySelector<HTMLInputElement>('#custom-density')!
  const result = calculator.querySelector('output')!

  const update = () => {
    const reverse = direction.value === 'pages'
    const measured = spacing.value === 'custom'
    for (const [field, active] of [[pages, !reverse], [words, reverse], [custom, measured]] as const) {
      field.disabled = !active
      field.closest('label')!.hidden = !active
    }
    const input = reverse ? words : pages
    if (!input.validity.valid || (measured && !custom.validity.valid)) {
      result.value = 'Check the highlighted value and its allowed range.'
      return
    }
    const density = measured ? custom.valueAsNumber : 500 / Number(spacing.value)
    const estimate = reverse ? words.valueAsNumber / density : pages.valueAsNumber * density
    const unit = reverse ? 'page' : 'word'
    const rounded = reverse ? Math.round(estimate * 100) / 100 : Math.round(estimate)
    result.value = rounded === 0
      ? (reverse ? 'Less than 0.01 page' : 'Less than 1 word')
      : 'About ' + rounded.toLocaleString('en') + ' ' + unit + (rounded === 1 ? '' : 's')
  }
  calculator.addEventListener('input', update)
  update()
}
