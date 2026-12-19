async page => {
  // Use the static build. Simulate both the control request and a streaming
  // response so the test can pause between labels without any real printer.
  const check = (ok, message) => { if (!ok) throw new Error(message) }
  const dialog = page.getByRole('dialog', { name: 'Review and print batch' })
  const inline = page.getByRole('region', { name: 'USB printer' })
  const button = name => page.getByRole('button', { name, exact: true })
  const click = name => button(name).click({ timeout: 4000 })
  const consent = page.getByRole('checkbox')
  const progress = page.getByRole('progressbar')
  const input = name => page.getByRole('spinbutton', { name, exact: true })
  let scope = inline
  const wait = text => scope.getByText(text, { exact: true }).waitFor({ timeout: 4000 })
  async function start(count) {
    if (scope === dialog) await wait('Ready')
    check(await consent.isChecked(), 'Retain confirmation when starting a run')
    await click('Print first label')
    await wait('1 of ' + count + ' labels submitted')
    await click('Print remaining ' + (count - 1) + ' labels')
    await button('Abort printing').waitFor({ timeout: 4000 })
  }
  const send = (n, result) => page.evaluate(([n, result]) => window.simulate.send(n, result), [n, result])
  const block = route => route.abort()
  await page.route('**/api/dymo/**', block)
  try {
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.reload()
    for (const [name, text] of Object.entries({ 'Line 1': 'pBRP007', 'Line 2': 'Prep A', 'Line 3': 'BRP', 'Cap 1': '007' })) {
      await page.getByRole('textbox', { name, exact: true }).fill(text)
    }
    await page.evaluate(() => {
      const original = window.fetch
      const encoder = new TextEncoder()
      let controller, sent, ticket
      const state = window.simulate = {
        checks: 0, jobs: 0, stops: 0, loseStop: false,
        send(n, result) {
          const push = obj => controller.enqueue(encoder.encode(JSON.stringify(obj) + '\n'))
          while (sent < n) push({ progress: ++sent })
          if (result) {
            push(result)
            controller.close()
          }
        },
      }
      window.fetch = async (url, options) => {
        if (!String(url).startsWith('/api/dymo/')) return original(url, options)
        const headers = new Headers(options.headers)
        if (url.endsWith('/status')) {
          ticket = 'simulated-' + ++state.checks
          return Response.json({ status: 0x18, ticket })
        }
        if (headers.get('x-dymo-ticket') !== ticket) throw new Error('Mismatched ticket')
        if (url.endsWith('/abort')) {
          state.stops++
          if (state.loseStop) throw new Error('No stop acknowledgement')
          return Response.json({ stopping: true }, { status: 202 })
        }
        if (!url.endsWith('/batch')) throw new Error('Unexpected request')
        state.jobs++
        if (headers.get('x-dymo-pairs') === '1') return Response.json({ submitted: true, pairs: 1 })
        if (headers.get('accept') !== 'application/x-ndjson') throw new Error('Missing progress request')
        const body = new ReadableStream({ start(c) { controller = c } })
        sent = -1
        state.send(0)
        return new Response(body, { headers: { 'Content-Type': 'application/x-ndjson' } })
      }
    })
    await input('Copies').fill('100')
    await consent.check({ timeout: 5000 })
    await start(100)
    check(!await dialog.isVisible() && await button('Batch').isDisabled() && await button('Test print').isDisabled(),
      'Keep the inline run visible and prevent competing actions')
    await send(34)
    await wait('35 of 100 labels submitted')
    check(await progress.getAttribute('value') === '35' && await progress.getAttribute('max') === '100',
      'Single label tracks the first copy and each subsequent copy')
    await click('Abort printing')
    await send(35, { aborted: true, pairs: 35 })
    await wait('36 of 100 labels submitted')
    await click('Review remaining 64 labels')
    check(await input('Copies').inputValue() === '64' && await consent.isChecked(),
      'Keep confirmation and review only the unsent copies')
    await start(64)
    await send(62, { submitted: true, pairs: 63 })
    await inline.getByText(/Submitted all 64 labels/).waitFor({ timeout: 4000 })
    check(await input('Copies').inputValue() === '1' && await button('Batch').isEnabled(), 'Unlock after finishing copies')

    await click('Batch')
    scope = dialog
    await click('Review and print batch')
    await input('Copies').fill('8')
    await start(8)
    await send(2)
    await wait('3 of 8 labels submitted')
    await page.keyboard.press('Escape')
    check(await dialog.isVisible() && await button('Close print review').isDisabled(), 'Keep an active run visible')
    await page.evaluate(() => { window.simulate.loseStop = true })
    await click('Abort printing')
    await dialog.getByRole('alert').waitFor({ timeout: 3000 })
    await page.evaluate(() => { window.simulate.loseStop = false })
    await click('Abort printing')
    check(await button('Stopping…').isDisabled(), 'Wait for terminal result before reporting a stop')
    await send(3, { aborted: true, pairs: 3 })
    await wait('4 of 8 labels submitted')
    await click('Review remaining 4 labels')
    check(await input('Copies').inputValue() === '4' && await consent.isChecked(), 'Reset only the manual quantity')
    await start(4)
    await click('Abort printing')
    await send(2, { submitted: true, pairs: 3 })
    await dialog.waitFor({ state: 'hidden', timeout: 4000 })
    check(await page.getByText(/Submitted all 4 labels/).isVisible(), 'A late stop cannot override full submission')

    await page.locator('input[type=file]').setInputFiles('tests/fixtures/DYMOmite-96.xlsx')
    await click('Import batch')
    await click('Review and print batch')
    await input('First label').fill('7')
    await input('Last label').fill('86')
    await start(80)
    await send(19)
    await wait('20 of 80 labels submitted')
    await wait('25%')
    check(await progress.getAttribute('value') === '20' && await progress.getAttribute('max') === '80', 'Progress bar')
    check(await dialog.getByText(/Last submitted · Label 26 /).isVisible(), 'Workbook range offset')
    await page.screenshot({ path: 'output/playwright/batch-progress.png' })
    await click('Abort printing')
    await send(20, { aborted: true, pairs: 20 })
    await wait('21 of 80 labels submitted')
    await button('Review remaining 59 labels').waitFor({ timeout: 4000 })
    await page.screenshot({ path: 'output/playwright/batch-stopped.png' })
    await click('Review remaining 59 labels')
    check(await input('First label').inputValue() === '28' && await input('Last label').inputValue() === '86',
      'Resume uses the original workbook coordinates')
    await wait('Ready')
    await dialog.locator('image').waitFor({ timeout: 5000 })
    check(await consent.isChecked() && await button('Print first label').isEnabled(), 'Resume with the same confirmation')
    const counts = await page.evaluate(() => {
      const { checks, jobs, stops } = window.simulate
      return { checks, jobs, stops }
    })
    check(counts.jobs === 10 && counts.stops === 5 && counts.checks === 11, 'No automatic restart or duplicate stop')
    return { result: 'PASS', ...counts }
  } finally {
    await page.reload()
    await page.unroute('**/api/dymo/**', block)
  }
}
