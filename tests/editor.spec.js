import { test, expect } from '@playwright/test'
import jsQR from 'jsqr'
import { readFile } from 'node:fs/promises'

const password = 'sample test passphrase'
const action = (page, name) => page.locator('#library-body').getByRole('button', { name, exact: true }).click()
async function more(page, id) {
  await page.click('.more-tools summary')
  await page.click('#' + id)
}

async function submit(page, label, value = password) {
  await page.getByPlaceholder('Password', { exact: true }).fill(value)
  const confirm = page.getByPlaceholder('Confirm password')
  if (await confirm.count()) await confirm.fill(value)
  await action(page, label)
}

async function stored(page) {
  return page.evaluate(() => new Promise((resolve, reject) => {
    const open = indexedDB.open('onlinenotepad')
    open.onsuccess = () => {
      const tx = open.result.transaction(['notes', 'versions'])
      const notes = tx.objectStore('notes').getAll()
      const versions = tx.objectStore('versions').getAll()
      tx.oncomplete = () => {
        open.result.close()
        resolve(JSON.stringify([notes.result, versions.result]))
      }
      tx.onabort = () => reject(tx.error)
    }
    open.onerror = () => reject(open.error)
  }))
}

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await page.click('#analytics-reject')
  await expect(page.locator('#note')).toBeEnabled()
})

test('encrypted notes, history, backups and QR transfer', async ({ page, browser }) => {
  const editor = page.locator('#note')
  await editor.fill('Private first version')
  await editor.press('Control+s')
  await editor.fill('Private revision')
  await more(page, 'protect')
  await submit(page, 'Protect note')
  await expect(page.locator('#unlock')).toBeVisible()
  expect(await stored(page)).not.toContain('Private')
  await page.reload()
  await page.click('#unlock')
  await submit(page, 'Unlock', 'incorrect password')
  await expect(page.locator('#library [role=alert]')).toContainText('Incorrect password')
  await submit(page, 'Unlock')
  await expect(editor).toHaveValue('Private revision')
  await more(page, 'versions')
  await expect(page.locator('#library-body')).toContainText('Private first version')
  await page.click('#library-close')
  await editor.fill('Private edit 한글')
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#backup')])
  const backup = await readFile(await download.path(), 'utf8')
  expect(backup).not.toContain('Private')
  expect(JSON.parse(backup)[0].encrypted).toBe(true)
  await page.click('#share')
  await action(page, 'Password-protected link or QR code')
  await submit(page, 'Create protected link')
  await action(page, 'Show QR code')
  const [width, pixels] = await page.locator('#library canvas').evaluate(canvas =>
    [canvas.width, Array.from(canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data)])
  const link = jsQR(new Uint8ClampedArray(pixels), width, width).data
  expect(link).toBe(await page.locator('#library input').inputValue())
  expect(link).not.toContain('Private')
  const recipient = await browser.newPage()
  await recipient.goto(link)
  await submit(recipient, 'Unlock')
  await expect(recipient.locator('#note')).toHaveValue('Private edit 한글')
  await recipient.reload()
  await expect(recipient.locator('#unlock')).toBeVisible()
  expect(await stored(recipient)).not.toContain('Private')
  await recipient.close()
  await page.click('#library-close')
  await more(page, 'protect')
  await action(page, 'Lock now')
  await page.click('#unlock')
  await submit(page, 'Unlock')
  await expect(editor).toHaveValue('Private edit 한글')
})

test('bulk actions respect filtered notes', async ({ page }) => {
  for (const text of ['keep', 'project A', 'project B']) {
    await page.click('#new-note')
    await page.fill('#note', text)
  }
  async function select() {
    await page.fill('#search', 'project')
    await page.click('#manage-notes')
    await action(page, 'Select notes')
    await page.getByLabel('Select all').check()
  }
  await select()
  const [download] = await Promise.all([page.waitForEvent('download'), action(page, 'Export selected')])
  const backup = JSON.parse(await readFile(await download.path(), 'utf8'))
  expect(backup.map(n => n.text).sort()).toEqual(['project A', 'project B'])
  await action(page, 'Move to folder')
  page.once('dialog', dialog => dialog.accept('Projects'))
  await action(page, 'New folder')
  await page.selectOption('#folder-filter', { label: 'Projects' })
  await expect(page.locator('.note-title:visible')).toHaveCount(2)
  await select()
  page.once('dialog', dialog => dialog.accept())
  await action(page, 'Delete selected')
  await expect(page.locator('.note-title')).toHaveText(['keep'])
  await page.click('#manage-notes')
  await action(page, 'Recycle bin (2)')
  await expect(page.locator('#library-body button')).toHaveCount(2)
})

test('offline literal replacement, Markdown preview and download', async ({ page, context }) => {
  await page.waitForFunction(() => !!navigator.serviceWorker.controller)
  await context.setOffline(true)
  await page.reload()
  const original = '# Title\n**word word** <script>bad()</script> ![x](https://example.org/x)'
  await page.fill('#note', original)
  await more(page, 'find')
  await page.getByPlaceholder('Find', { exact: true }).fill('word')
  await page.getByPlaceholder('Replace with').fill('$&')
  await action(page, 'Replace')
  await expect(page.locator('#note')).toHaveValue(original.replace('word', () => '$&'))
  await action(page, 'Replace all')
  await page.click('#library-close')
  await more(page, 'markdown')
  await expect(page.locator('.markdown strong')).toHaveText('$& $&')
  await expect(page.locator('.markdown img,.markdown script')).toHaveCount(0)
  await page.click('#library-close')
  await page.click('.downloads summary')
  const [md] = await Promise.all([page.waitForEvent('download'), page.click('#download-md')])
  expect(md.suggestedFilename()).toBe('note.md')
  expect(await readFile(await md.path(), 'utf8')).toBe(await page.inputValue('#note'))
})

test('mobile menus and distinct cards in every language', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 720 })
  for (const lang of ['', 'de/', 'es/', 'fr/', 'ko/', 'pt/']) {
    await page.goto('/' + lang)
    await page.click('.more-tools summary')
    const box = await page.locator('.more-panel').boundingBox()
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(361)
    const titles = await page.locator('.features h3').allTextContents()
    expect(titles.length).toBe(22)
    expect(new Set(titles).size).toBe(titles.length)
  }
})

test('protect an empty draft before typing and relock on note switch', async ({ page }) => {
  await more(page, 'protect')
  await submit(page, 'Protect note')
  await expect(page.locator('#library')).toBeHidden()
  await page.fill('#note', 'Private from first edit')
  await page.click('#new-note')
  await page.click('.note-title:has-text("Protected note")')
  await expect(page.locator('#unlock')).toBeVisible()
  expect(await stored(page)).not.toContain('Private')
  await page.click('#unlock')
  await submit(page, 'Unlock')
  await expect(page.locator('#note')).toHaveValue('Private from first edit')
})
