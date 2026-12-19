async page => {
  // Run on the static build. Simulate the full 201-label job, including a
  // roll change and an uncertain reply, without any connection to a printer.
  const check = (ok, message) => { if (!ok) throw new Error(message) }
  const button = name => page.getByRole('button', { name, exact: true })
  const click = name => button(name).click({ timeout: 3000 })
  const field = name => page.getByRole('textbox', { name, exact: true })
  const dialog = page.getByRole('dialog')
  const checkbox = dialog.getByRole('checkbox')
  const load = name => page.locator('input[type=file]').setInputFiles('tests/fixtures/' + name + '.xlsx')
  let checks = 0, loseReply = false, paperEmpty = false
  const captures = []
  const route = intercepted => {
    const req = intercepted.request()
    if (req.url().endsWith('/status')) {
      checks++
      return intercepted.fulfill({ json: paperEmpty ? { status: 0x38 } : { status: 24, ticket: 'fake-' + checks } })
    }
    captures.push(Number(req.headers()['x-dymo-pairs']))
    if (loseReply) return intercepted.abort()
    return intercepted.fulfill({ json: { submitted: true, pairs: captures.at(-1) } })
  }
  const range = async (first, last) => {
    await dialog.locator('image').waitFor({ timeout: 5000 })
    for (const [name, n] of [['First label', first], ['Last label', last]]) {
      check(await dialog.getByRole('spinbutton', { name }).inputValue() === String(n), 'Unexpected ' + name)
    }
  }
  const canQuit = () => page.evaluate(() => window.dispatchEvent(new Event('beforeunload', { cancelable: true })))
  await page.route('**/api/dymo/**', route)
  try {
    await page.setViewportSize({ width: 1220, height: 800 })
    await page.reload()
    const mainPrinter = page.getByRole('region', { name: 'USB printer' })
    const status = mainPrinter.locator('[role=status]')
    check(await status.textContent() === '' && checks === 0, 'No idle status text or startup checks')
    await click('Test connection')
    await status.filter({ hasText: /^Ready$/ }).waitFor({ timeout: 3000 })
    check(checks === 1 && captures.length === 0 && !await dialog.isVisible(), 'Status only in single mode')
    paperEmpty = true
    const confirm = mainPrinter.getByRole('checkbox')
    check(await confirm.isDisabled() && await button('Print 1 label').isDisabled(), 'Placeholders cannot print')
    await field('Cap 1').fill('123')
    await confirm.check()
    await click('Print 1 label')
    await status.filter({ hasText: /Out of labels/ }).waitFor({ timeout: 3000 })
    check(checks === 2 && captures.length === 0 && !await dialog.isVisible(),
      'Direct print checks independently and does not send on an empty roll')
    await confirm.uncheck()
    await click('Clear cap text')
    await click('Batch')
    await click('Test connection')
    await status.filter({ hasText: /Out of labels/ }).waitFor({ timeout: 3000 })
    paperEmpty = false
    await click('Review and print batch')
    await dialog.getByText('Ready', { exact: true }).waitFor({ timeout: 3000 })
    check(checks === 4 && captures.length === 0 && await checkbox.isDisabled(),
      'Batch review independently checks readiness and blocks blank labels')
    await click('Cancel')
    await click('Single label')
    await field('Cap 1').fill('123')
    for (const value of ['001\n002', 'A\tB']) {
      await field('Cap 1').evaluate((el, value) => {
        const clipboardData = new DataTransfer()
        clipboardData.setData('text/plain', value)
        if (el.dispatchEvent(new ClipboardEvent('paste', { clipboardData, cancelable: true, bubbles: true }))) {
          throw new Error('Paste was not prevented')
        }
      }, value)
      check(await page.getByRole('alert').isVisible(), 'Explain rejected paste')
      check(await field('Cap 1').textContent() === '123', 'Preserve cap after rejected paste')
    }
    await page.keyboard.insertText('001\n002')
    check(await field('Cap 1').textContent() === '123', 'Reject native multiline insert')
    await click('Test print')
    await click('Adjust roll settings')
    const pitch = page.getByRole('spinbutton', { name: 'Label spacing' })
    await pitch.fill('61.5')
    await click('Apply settings')
    await click('Cancel')
    await page.reload()
    check(await field('Cap 1').textContent() === '', 'Do not persist label content')
    await click('Test print')
    await click('Adjust roll settings')
    check(await pitch.inputValue() === '61.5', 'Applied calibration persisted')
    await click('Restore defaults')
    check(await pitch.inputValue() === '60', 'Reset to Andwin defaults')
    await click('Apply settings')
    await click('Cancel')
    await click('Batch')
    await load('review-warnings')
    await dialog.waitFor()
    const warning = await dialog.innerText()
    check(/hidden row/i.test(warning) && /formula/i.test(warning) && /duplicate cap/i.test(warning), 'Workbook warnings')
    check(await button('Import batch').isDisabled(), 'Explicit confirmation for hidden rows and formulas')
    await checkbox.check({ timeout: 4000 })
    await click('Import batch')
    await click('Test connection')
    await status.filter({ hasText: /^Ready$/ }).waitFor({ timeout: 3000 })
    check(!captures.length, 'Status only with imported workbook')
    check(await canQuit(), 'Import alone does not require quit confirmation')
    await click('Next row')
    check(await button('2 to check').isVisible(), 'Both duplicates flagged')
    await field('Cap 1').fill('002')
    check(!await button('2 to check').isVisible(), 'Remove warning after editing')
    await click('Single label')
    check(!await canQuit(), 'Preserve unsaved edit protection in single mode')
    await click('Batch')
    await field('Cap 1').fill('001')
    check(await canQuit(), 'Reverting edit clears protection')
    await load('long-run')
    await click('Replace batch')
    for (const first of [1, 101, 201]) {
      const before = captures.length
      await click(first === 1 ? 'Review and print batch' : 'Next batch')
      await range(first, Math.min(first + 99, 201))
      check(before === captures.length, 'Opening a review cannot submit')
      if (first === 1) {
        check(!await checkbox.isChecked() && await button('Print first label').isDisabled(),
          'Acknowledging import warnings does not confirm the roll')
        await checkbox.check({ timeout: 4000 })
      } else check(await checkbox.isChecked(), 'Keep confirmation for the next range')
      if (first === 101) {
        check((await dialog.locator('option:checked').innerText()).includes('Copy 2/3'), 'Resume within a row')
      }
      if (first < 201) {
        await click('Print first label')
        await button('Print remaining 99 labels').waitFor({ timeout: 4000 })
        await click('Print remaining 99 labels')
      } else await click('Print 1 label')
      await dialog.waitFor({ state: 'hidden', timeout: 4000 })
    }
    check(captures.join() === '1,99,1,99,1', 'Exact physical counts')
    check(!await button('Next batch').isVisible(), 'No next batch after completion')
    check((await status.innerText()).includes('Submitted'), 'Show success for current job')
    await field('Line 1').fill('changed')
    check(!(await status.innerText()).includes('Submitted'), 'No stale success after editing')
    await load('long-run')
    await click('Replace batch')
    await click('Review and print batch')
    await range(1, 100)
    check(await checkbox.isChecked(), 'Keep confirmation after replacing a workbook')
    await click('Print first label')
    await button('Print remaining 99 labels').waitFor()
    loseReply = true
    await click('Print remaining 99 labels')
    await click('Close')
    check(!await button('Next batch').isVisible(), 'No automatic suggestion for an uncertain job')
    await click('Review and print batch')
    check(await dialog.getByRole('spinbutton', { name: 'First label' }).inputValue() === '', 'Choose range manually')
    await click('Cancel')
    return { result: 'PASS', checks, captures }
  } finally {
    await page.reload()
    await page.unroute('**/api/dymo/**', route)
  }
}
