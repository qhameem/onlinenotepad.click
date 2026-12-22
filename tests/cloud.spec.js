import { test, expect } from '@playwright/test'

const action = (page, name) => page.locator('#library-body').getByRole('button', { name, exact: true }).click()
const editor = page => page.locator('#library .ql-editor')
const synced = page => expect(page.locator('#library [role=status]')).toHaveText('Synced')

test.beforeEach(async ({ page }) => {
  page.setDefaultTimeout(6000)
  await page.goto('/')
  await page.click('#analytics-reject')
  await page.fill('#note', 'Local draft')
})

async function attach(page) {
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Attach image' }).click(),
  ])
  await chooser.setFiles('public/favicon-96x96.png')
  await expect(page.locator('.ql-editor img')).toHaveCount(1)
}

test('rich text and image attachments survive local reload and backup', async ({ page }) => {
  await page.click('.more-tools summary')
  await page.click('#rich')
  const local = page.locator('#rich-editor .ql-editor')
  await local.selectText()
  await page.getByRole('button', { name: 'Bold', exact: true }).click()
  await expect(local.locator('strong')).toHaveText('Local draft')
  await local.press('End')
  await attach(page)
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#backup')])
  const { readFile } = await import('node:fs/promises')
  expect(await readFile(await download.path(), 'utf8')).toContain('data:image/')
  await page.reload()
  await expect(local.locator('strong')).toHaveText('Local draft')
  await expect(local.locator('img')).toHaveCount(1)
  await expect(page.locator('.note-title')).not.toContainText('ONP-RICH')
})

test('cloud notes merge concurrent edits and reopen on another device', async ({ page, browser }) => {
  await page.click('#share')
  await action(page, 'Cloud sync and collaboration')
  await action(page, 'Create cloud note')
  await expect(editor(page)).toContainText('Local draft')
  const link = await page.locator('#library input[readonly]').inputValue()
  const peer = await browser.newPage()
  await peer.goto(link)
  await expect(editor(peer)).toContainText('Local draft')
  await Promise.all([editor(page).press('End'), editor(peer).press('End')])
  await Promise.all([page.keyboard.insertText(' Alice'), peer.keyboard.insertText(' Bob')])
  for (const client of [page, peer]) {
    await expect(editor(client)).toContainText('Alice', { timeout: 9500 })
    await expect(editor(client)).toContainText('Bob', { timeout: 9500 })
    await synced(client)
  }
  await attach(page)
  await expect(editor(peer).locator('img')).toHaveCount(1)
  await peer.reload()
  await peer.click('#manage-notes')
  await action(peer, 'Cloud notes and links')
  await peer.locator('.cloud-item button').first().click()
  await expect(editor(peer)).toContainText('Alice')
  await expect(editor(peer)).toContainText('Bob')
  await peer.close()
  await page.click('#library-close')
  await expect(page.locator('#note')).toHaveValue('Local draft')
})

test('hosted snapshots enforce duration, immutable access and owner deletion', async ({ page, browser }) => {
  await page.click('#share')
  await action(page, 'Expiring link')
  await action(page, '1 hour')
  const link = await page.locator('#library input[readonly]').inputValue()
  const key = link.split('=')[1].split('.')[0]
  const api = data => page.request.post('/notes.php', { data: { key, ...data } })
  const read = await (await api({ action: 'read' })).json()
  expect(read.expires - Date.now() / 1000).toBeGreaterThan(3500)
  expect(read.expires - Date.now() / 1000).toBeLessThanOrEqual(3600)
  expect(read.payload).not.toContain('Local draft')
  expect((await api({ action: 'write', revision: 1, payload: read.payload })).status()).toBe(409)
  expect((await api({ action: 'delete', owner: 'invalid' })).status()).toBe(404)
  const peer = await browser.newPage()
  await peer.goto(link)
  await expect(editor(peer)).toHaveText('Local draft')
  await expect(editor(peer)).toHaveAttribute('contenteditable', 'false')
  await action(peer, 'Save a local copy')
  await expect(peer.locator('#note')).toHaveValue('Local draft')
  await peer.close()
  await page.click('#library-close')
  await page.click('#manage-notes')
  await action(page, 'Cloud notes and links')
  await page.locator('.cloud-item button').last().click()
  page.once('dialog', dialog => dialog.accept())
  await action(page, 'Delete from server')
  await expect(page.locator('.cloud-item')).toHaveCount(0)
  expect((await api({ action: 'read' })).status()).toBe(404)
})

test('expired links are denied before scheduled cleanup', async ({ page }) => {
  await page.click('#share')
  await action(page, 'Expiring link')
  await action(page, '7 days')
  const key = (await page.locator('#library input[readonly]').inputValue()).split('=')[1].split('.')[0]
  const { execFileSync } = await import('node:child_process')
  const { createHash } = await import('node:crypto')
  const id = createHash('sha256').update(key).digest('hex')
  const env = { ...process.env, NOTEPAD_DATA_DIR: process.env.NOTEPAD_TEST_DIR }
  const db = '$db = new PDO("sqlite:".getenv("NOTEPAD_DATA_DIR")."/notes.sqlite");'
  execFileSync('php', ['-r', db + '$db->prepare("UPDATE documents SET expires=1 WHERE id=?")->execute([$argv[1]]);', id], { env })
  expect((await page.request.post('/notes.php', { data: { action: 'read', key } })).status()).toBe(404)
  execFileSync('php', ['dist/notes.php', 'purge'], { env })
  const remaining = execFileSync('php', ['-r', db + '$q=$db->prepare("SELECT count(*) FROM documents WHERE id=?");$q->execute([$argv[1]]);echo $q->fetchColumn();', id], { env })
  expect(remaining.toString()).toBe('0')
})
