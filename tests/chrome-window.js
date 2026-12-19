async page => {
  // Use the static build. Large workbooks can scroll inside their table,
  // but the editor, printer controls and print dialogs must fit the window.
  const sizes = [
    [768, 1024], [800, 500], [1024, 600], [1152, 648], [1280, 720], [1366, 768],
    [1280, 800], [1440, 820], [1440, 900], [1920, 1080],
  ]
  const check = (ok, message) => { if (!ok) throw new Error(message) }
  const button = name => page.getByRole('button', { name, exact: true })
  const click = name => button(name).click({ timeout: 3000 })
  const dialog = page.getByRole('dialog')
  const inline = page.getByRole('region', { name: 'USB printer' })
  const ready = (scope = dialog) => scope.getByText('Ready', { exact: true }).waitFor({ timeout: 3000 })
  const consent = dialog.getByRole('checkbox')
  const confirm = inline.getByRole('checkbox')
  let checks = 0, submissions = 0, views = 0
  const route = intercepted => {
    if (intercepted.request().url().endsWith('/status')) {
      return intercepted.fulfill({ json: { status: 0x18, ticket: 'simulated-' + ++checks } })
    }
    submissions++
    return intercepted.fulfill({ json: { submitted: true, pairs: 1 } })
  }

  async function fits(view) {
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height })
      const problems = await page.evaluate(() => {
        const problems = []
        const bounds = document.documentElement
        if (bounds.scrollHeight > innerHeight || bounds.scrollWidth > innerWidth || scrollY) problems.push('page')
        const canvas = document.querySelector('.preview .canvas').getBoundingClientRect()
        const pair = document.querySelector('.preview .paper').getBoundingClientRect()
        if (pair.left <= canvas.left || pair.right >= canvas.right || pair.top <= canvas.top ||
            pair.bottom >= canvas.bottom) problems.push('clipped label')
        if (pair.width < canvas.width * 0.94 && pair.height < canvas.height * 0.85) problems.push('undersized label')
        for (const panel of document.querySelectorAll(
          '.editor, .field, .workbench, .preview, .batch-panel, .batch-head, .print-panel, dialog[open], .print-modal[open] .review-body'
        )) {
          const rect = panel.getBoundingClientRect()
          if (rect.top < 0 || rect.bottom > innerHeight + 0.5 || panel.scrollHeight > panel.clientHeight + 1 ||
              panel.scrollWidth > panel.clientWidth + 1) problems.push(panel.className)
        }
        for (const control of document.querySelectorAll(
          '.field, .preview > .canvas, .batch-panel .table-wrap, .printer-actions button, .single-actions button, .single-copies input, dialog[open] .modal-actions button'
        )) {
          const rect = control.getBoundingClientRect()
          if (rect.height < 22 || rect.bottom > innerHeight || rect.right > innerWidth) problems.push(control.className)
        }
        return problems
      })
      check(!problems.length, view + ' at ' + width + 'x' + height + ' has overflow or clipped content in ' + problems)
      views++
    }
  }

  await page.route('**/api/dymo/**', route)
  try {
    await page.clock.install()
    await page.reload()
    for (const [name, text] of Object.entries({ 'Line 1': 'pBRP007', 'Line 2': 'Prep A', 'Line 3': 'BRP', 'Cap 1': '007' })) {
      await page.getByRole('textbox', { name, exact: true }).fill(text)
    }
    await button('Test print').waitFor()
    await page.evaluate(() => document.fonts.ready)
    await fits('Single label')
    await confirm.check()
    await inline.getByRole('spinbutton', { name: 'Copies' }).fill('100')
    await fits('Single label with 100 copies')
    check(!checks && !submissions, 'Editing a single label makes no USB requests')
    await click('Print first label')
    await ready(inline)
    await fits('Inspect first copy inline')
    await page.clock.fastForward(5 * 60_000)
    await ready(inline)
    check(checks === 3 && await confirm.isChecked() && await button('Print remaining 99 labels').isEnabled(),
      'A long inspection renews the printer ticket without clearing confirmation')
    await click('Cancel')
    await page.clock.fastForward(5 * 60_000)
    check(checks === 3 && submissions === 1 && await button('Print 1 label').isEnabled(),
      'Canceling stops automatic checks and returns to one copy')
    await click('Test print')
    await ready()
    check(await consent.isChecked(), 'Test print shares the Single label confirmation')
    await fits('Test print')
    await click('Adjust roll settings')
    await page.getByRole('spinbutton', { name: 'Label spacing' }).fill('10')
    await fits('Roll settings with a validation error')
    await page.keyboard.press('Escape')
    await click('Cancel')
    await click('Batch')
    await fits('Manual batch')
    await page.locator('input[type=file]').setInputFiles('tests/fixtures/DYMOmite-96.xlsx')
    await button('Import batch').waitFor()
    await fits('Review import')
    await click('Import batch')
    await fits('Imported batch')
    await page.getByRole('spinbutton', { name: 'Cap point size' }).fill('5')
    await click('Review and print batch')
    await ready()
    await dialog.locator('image').waitFor()
    await fits('Batch with small text')
    check(await consent.isChecked(), 'Batch shares the Single label confirmation')
    await click('Print first label')
    await button('Print remaining 95 labels').waitFor()
    await ready()
    await fits('Verify first label')
    check(await consent.isChecked() && submissions === 2, 'Only the inspected labels were submitted')
    await click('Cancel')
    await page.getByRole('spinbutton', { name: 'Cap point size' }).fill('40')
    await page.getByRole('spinbutton', { name: 'Tube point size' }).fill('40')
    await fits('Multiple size warnings')
    await click('Clear cap text')
    await click('Clear tube text')
    await fits('Empty row')
    await click('Close batch')
    await dialog.getByRole('button', { name: 'Close batch' }).click()
    return { result: 'PASS', views, checks, submissions }
  } finally {
    await page.reload()
    await page.unroute('**/api/dymo/**', route)
  }
}
