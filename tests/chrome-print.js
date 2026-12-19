async page => {
  // Run with playwright-cli against the local app. Intercept every USB call,
  // including status, so even a successful "print" uses a fake ticket only.
  const check = (ok, message) => { if (!ok) throw new Error(message) }
  const button = name => page.getByRole('button', { name, exact: true })
  const click = name => button(name).click({ timeout: 3000 })
  const dialog = page.getByRole('dialog', { name: 'Review test print' })
  const image = dialog.locator('image')
  const consent = dialog.getByRole('checkbox')
  const send = dialog.getByRole('button', { name: 'Print 1 label' })
  const single = page.getByRole('region', { name: 'USB printer' })
  const print = single.getByRole('button', { name: 'Print 1 label' })
  const confirm = single.getByRole('checkbox')
  const status = dialog.getByRole('status')
  const verify = async () => {
    await status.filter({ hasText: 'Ready' }).waitFor({ timeout: 7000 })
  }
  const field = name => page.getByRole('textbox', { name, exact: true })
  const captures = []
  let checks = 0, loseReply = false, paperEmpty = true
  const route = async route => {
    const request = route.request()
    if (request.url().endsWith('/status')) {
      checks++
      return route.fulfill({ json: paperEmpty ? { status: 0x38 } : { status: 0x18, ticket: 'fake-' + checks } })
    }
    captures.push({ headers: request.headers(), body: request.postDataBuffer() })
    if (loseReply) return route.abort()
    return route.fulfill({ json: { submitted: true, pairs: Number(request.headers()['x-dymo-pairs'] ?? 1) } })
  }
  // Decode the actual proof shown to the operator independently of the app.
  const pixels = (source = image) => source.evaluate(async el => {
    const png = new Image()
    png.src = el.getAttribute('href')
    await png.decode()
    const canvas = document.createElement('canvas')
    canvas.width = png.width
    canvas.height = png.height
    const ctx = canvas.getContext('2d')
    ctx.drawImage(png, 0, 0)
    const rgba = ctx.getImageData(0, 0, png.width, png.height).data
    const result = []
    for (let y = 0; y < png.height; y++) {
      for (let x = 0; x < png.width; x += 8) {
        let byte = 0
        for (let bit = 0; bit < 8; bit++) {
          const i = ((y * png.width) + x + bit) * 4
          if (x + bit < png.width && rgba[i] === 0) byte += 2 ** (7 - bit)
        }
        result.push(byte)
      }
    }
    return result
  })
  await page.route('**/api/dymo/**', route)
  try {
    await page.setViewportSize({ width: 1280, height: 780 })
    await page.reload()
    for (const [name, text] of Object.entries({ 'Line 1': 'pBRP007', 'Line 2': 'Prep A', 'Line 3': 'BRP', 'Cap 1': '007' })) {
      await page.getByRole('textbox', { name, exact: true }).fill(text)
    }
    check(checks === 0 && await button('Test connection').isEnabled(), 'Optional check available in the editor')
    check(!await confirm.isChecked() && await print.isDisabled(), 'Direct printing needs roll confirmation')
    await click('Test print')
    await dialog.waitFor({ timeout: 3000 })
    check(await dialog.getByRole('spinbutton', { name: 'Copies' }).count() === 0, 'Test prints stay at one copy')
    const sample = await pixels()
    check(sample.length === 38 * 709 && sample.some(Boolean), 'Photo-based roll geometry')
    // Confirm the two transverse ticks of each piece are at the new
    // physical centers, independently of the gray guides on the proof.
    const inkNear = (x, y) => {
      for (let row = y - 1; row <= y + 1; row++) {
        if (sample[row * 38 + (x >> 3)] & (128 >> (x & 7))) return true
      }
      return false
    }
    check(inkNear(97, 275) && inkNear(203, 275), 'Tube ticks at 12.7, 23.3 mm')
    check(inkNear(113, 586) && inkNear(194, 586), 'Cap ticks at 13, 49.6 mm')
    await status.filter({ hasText: 'Out of labels' }).waitFor({ timeout: 2500 })
    check(checks === 1 && await send.isDisabled() && await consent.isDisabled(), 'Automatic paper-empty check')
    paperEmpty = false
    await verify()
    check(checks === 2 && !await consent.isChecked() && await send.isDisabled(), 'Require confirmation on first use')
    check(await status.innerText() === 'Ready', 'Readable printer status')
    check(!/pair|tube first|dpi|dots|guides|Andwin|\bmm\b/i.test(await dialog.innerText()), 'Concise test review')
    await page.screenshot({ path: 'output/playwright/andwin-proof.png' })
    await consent.check()
    check(await send.isEnabled(), 'Confirmation enables printing')
    await click('Current label')
    check(await send.isEnabled() && await consent.isChecked(), 'Changing test content keeps confirmation')
    const current = await pixels()
    check(JSON.stringify(sample) !== JSON.stringify(current), 'Current text replaces the sample')
    await dialog.getByText('Adjust roll settings').click()
    const settings = page.getByRole('dialog', { name: 'Adjust roll settings' })
    const pitch = settings.getByRole('spinbutton', { name: 'Label spacing' })
    const preview = settings.locator('image')
    await pitch.fill('58')
    check((await pixels(preview)).length === 38 * 685, 'Spacing updates raster')
    await pitch.fill('50.8')
    check(await preview.count() === 0 && await button('Apply settings').isDisabled(), 'Reject invalid settings')
    await click('Use Mac template')
    check((await pixels(preview)).length === 33 * 600, 'Original template is still available')
    await click('Apply settings')
    check(await send.isEnabled() && (await pixels()).length === 33 * 600, 'Changing settings updates the proof and keeps confirmation')
    await click('Adjust roll settings')
    await click('Restore defaults')
    await click('Apply settings')
    check(JSON.stringify(await pixels()) === JSON.stringify(current), 'Restore defaults')
    await click('Cancel')
    check(captures.length === 0, 'Cancel and check must not print')
    let previous = current
    for (const [name, piece] of [['Line 1', 'Tube'], ['Cap 1', 'Cap']]) {
      for (const mark of ['bold', 'italic', 'underline']) {
        await field(name).press('End')
        await field(name).press('Shift+ArrowLeft')
        await click(piece + ' ' + mark)
        await click('Test print')
        await click('Current label')
        check(await image.count() === 1, 'Proof failed: ' + await dialog.innerText())
        const next = await pixels()
        check(next.some((byte, i) => byte !== previous[i]), piece + ' ' + mark + ' must affect the proof')
        previous = next
        await page.keyboard.press('Escape')
      }
    }
    await field('Line 2').fill('5 µL · 4 °C')
    await click('Test print')
    await click('Current label')
    check(await image.count() === 1, 'Proof with Unicode and mixed styles')
    await click('Cancel')
    await page.getByRole('spinbutton', { name: 'Cap point size' }).fill('24')
    check(await print.isDisabled(), 'Block clipped labels in the editor')
    await click('Test print')
    await click('Current label')
    check(await send.isDisabled() && /clipped/.test(await dialog.innerText()), 'Reject overflow')
    await click('Cancel')
    await click('Cap automatic size')
    await click('Clear tube text')
    await field('Cap 1').fill('1234567')
    await click('Test print')
    await click('Current label')
    check(await image.count() === 1 && /below 6 pt/.test(await dialog.innerText()), 'Small cap only')
    await click('Cancel')
    await click('Clear cap text')
    check(await print.isDisabled(), 'Block blank labels even with a confirmed roll')
    await click('Test print')
    await click('Current label')
    check(await image.count() === 0 && await send.isDisabled(), 'Reject blank label')
    await click('Cancel')
    await click('Batch')
    await page.locator('input[type=file]').setInputFiles('public/DYMOmite-template.xlsx')
    await click('Import batch')
    await click('Test print')
    await click('Row 2')
    check(/Copies and other rows are ignored/.test(await dialog.innerText()), 'Scope')
    const row = await pixels()
    await verify()
    check(captures.length === 0, 'Editing, importing and proofing never submit labels')
    const ticket = 'fake-' + checks
    check(await consent.isChecked(), 'Keep confirmation after canceling and switching to Batch')
    await send.click()
    await dialog.waitFor({ state: 'hidden', timeout: 3000 })
    check(captures.length === 1 && captures[0].headers['x-dymo-ticket'] === ticket, 'Single mock submission')
    check(captures[0].headers['x-dymo-width'] === '300' && captures[0].body.length === row.length &&
      row.every((byte, i) => captures[0].body[i] === byte), 'All submitted dots must match the proof')
    check(await page.getByText(/Submitted one label/).isVisible(), 'Submitted state')
    await click('Test print')
    await verify()
    check(await send.isEnabled() && ticket !== 'fake-' + checks, 'Repeat a test with a fresh ticket and the same confirmation')
    loseReply = true
    await send.click()
    await status.filter({ hasText: 'unknown' }).waitFor({ timeout: 2500 })
    check(captures.length === 2 && await send.isDisabled(), 'Never retry after an uncertain transfer')
    await click('Cancel')
    loseReply = false
    await click('Single label')
    await field('Cap 1').fill('019')
    const copies = single.getByRole('spinbutton', { name: 'Copies', exact: true })
    check(await copies.inputValue() === '1' && !await copies.evaluate(el => el === document.activeElement),
      'Start at one copy without focusing the quantity')
    check(await print.isDisabled(), 'Inspect the strip after an uncertain job')
    await click('I’ve checked the strip')
    check(await confirm.isChecked() && await print.isEnabled(), 'Keep confirmation when returning to Single label')
    const before = checks
    await print.dblclick()
    await single.getByText(/Submitted one label/).waitFor({ timeout: 3000 })
    check(checks === before + 1 && captures.length === 3 && !await page.getByRole('dialog').isVisible(),
      'One check and one direct submission on a double click, without a dialog')

    await field('Cap 1').fill('020')
    await print.click()
    await single.getByText(/Submitted one label/).waitFor({ timeout: 3000 })
    check(checks === before + 2 && captures.length === 4 && captures[3].headers['x-dymo-ticket'] === 'fake-' + checks &&
      captures[3].body.some((byte, i) => byte !== captures[2].body[i]), 'Repeat with the new text and a fresh ticket')
    // Independently compare those exact bytes with the optional current-label test proof.
    await click('Test print')
    await click('Current label')
    const edited = await pixels()
    await click('Cancel')
    check(!captures[3].headers['x-dymo-pairs'] && captures[3].body.length === edited.length &&
      edited.every((byte, i) => captures[3].body[i] === byte), 'Single label prints the exact edited proof')

    await copies.click()
    await page.keyboard.type('2')
    await single.locator('button.primary:enabled').waitFor({ timeout: 3000 })
    check(await copies.inputValue() === '2' && await confirm.isChecked() && await button('Print first label').isEnabled(),
      'Replacing the default quantity keeps confirmation')
    for (const value of ['', '-1', '0', '1.5', '101']) {
      await copies.fill(value)
      check(await confirm.isDisabled() && await button('Print first label').isDisabled() &&
        await single.getByRole('alert').filter({ hasText: /1 to 100/ }).isVisible(),
        'Block invalid single-label copies ' + value)
    }
    await copies.fill('2')
    await click('Print first label')
    await single.getByText('Ready', { exact: true }).waitFor({ timeout: 3000 })
    check(!await copies.isVisible() && await confirm.isChecked() && captures.length === 5 &&
      !await page.getByRole('dialog').isVisible() && await page.locator('.editor[inert]').isVisible(),
      'Pause inline after the first of two copies and lock the editor')
    await click('Print remaining 1 label')
    await single.getByText(/Submitted all 2 labels/).waitFor({ timeout: 3000 })
    check(captures.length === 6 && captures.slice(4).every(({ headers, body }) =>
      headers['x-dymo-pairs'] === '1' && body.length === edited.length && edited.every((byte, i) => body[i] === byte)),
      'Both copies match the edited preview')
    check(await copies.inputValue() === '1' && await confirm.isChecked(), 'Finishing resets only the copies')
    loseReply = true
    await print.click()
    await single.getByText(/unknown/).waitFor({ timeout: 3000 })
    check(captures.length === 7 && await print.isDisabled(), 'Never retry an uncertain direct print')
    await click('I’ve checked the strip')
    loseReply = false
    await confirm.uncheck()
    check(await print.isDisabled(), 'Manually clearing confirmation blocks printing')
    await click('Test print')
    await verify()
    check(!await consent.isChecked() && await send.isDisabled(), 'Clearing confirmation applies to all modes')
    await consent.check()
    await click('Cancel')
    await page.reload()
    await click('Test print')
    await verify()
    check(!await consent.isChecked() && await send.isDisabled(), 'A new app instance requires confirmation again')
    await click('Cancel')
    return { result: 'PASS', mockChecks: checks, mockSubmissions: captures.length, rasterBytesCompared: row.length }
  } finally {
    await page.reload()
    await page.unroute('**/api/dymo/**', route)
  }
}
