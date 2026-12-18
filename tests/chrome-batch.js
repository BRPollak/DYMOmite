async page => {
  // Use an isolated static build. Intercept every printer request before
  // loading the editor, including status. No real ticket is ever used.
  const check = (ok, message) => { if (!ok) throw new Error(message) }
  const dialog = page.getByRole('dialog', { name: 'Review and print batch' })
  const image = dialog.locator('image')
  const consent = dialog.getByRole('checkbox')
  const button = name => page.getByRole('button', { name, exact: true })
  const click = name => button(name).click({ timeout: 4000 })
  const number = name => dialog.getByRole('spinbutton', { name, exact: true })
  const ready = () => image.waitFor({ timeout: 10000 })
  const review = async () => {
    const previous = checks
    await click('Review and print batch')
    await ready()
    await verify()
    check(checks === previous + 1, 'One automatic check per batch review')
  }
  const captures = []
  let checks = 0, loseReply = false, paperEmpty = false
  const route = async route => {
    const req = route.request()
    if (req.url().endsWith('/status')) {
      checks++
      return route.fulfill({ json: paperEmpty ? { status: 0x38 } : { status: 0x18, ticket: 'fake-' + checks } })
    }
    const headers = req.headers()
    captures.push({ url: req.url(), headers, body: req.postDataBuffer() })
    if (loseReply) return route.abort()
    return route.fulfill({ json: { submitted: true, pairs: Number(headers['x-dymo-pairs']) } })
  }
  const verify = async () => {
    await dialog.getByText('Ready', { exact: true }).waitFor({ timeout: 7000 })
    check(!await consent.isChecked(), 'A printer check must not approve the batch')
  }
  // Read the displayed PNG independently of the app’s packing code.
  async function pixels() {
    await ready()
    return image.evaluate(async element => {
      const png = new Image()
      png.src = element.getAttribute('href')
      await png.decode()
      const canvas = document.createElement('canvas')
      canvas.width = png.width
      canvas.height = png.height
      const ctx = canvas.getContext('2d')
      ctx.drawImage(png, 0, 0)
      const data = ctx.getImageData(0, 0, png.width, png.height).data
      const stride = Math.ceil(png.width / 8)
      const bytes = new Uint8Array(stride * png.height)
      for (let y = 0; y < png.height; y++) {
        for (let x = 0; x < png.width; x++) {
          if (!data[4 * (y * png.width + x)]) bytes[y * stride + (x >> 3)] |= 128 >> (x & 7)
        }
      }
      return Array.from(bytes)
    })
  }
  const matches = (body, proof, index = 0) => proof.every((byte, i) => body[index * proof.length + i] === byte)
  // On the rotated proof each cap line is a separate band of ink across
  // the roll. Check the default cap region independently of the editor.
  function capLineCount(proof) {
    let lines = 0, previous = false
    for (let x = 98; x <= 210; x++) {
      let ink = false
      for (let y = 530; y <= 642; y++) {
        if (proof[y * 38 + (x >> 3)] & (128 >> (x & 7))) ink = true
      }
      if (ink && !previous) lines++
      previous = ink
    }
    return lines
  }
  const printFirst = button('Print first label')
  const remaining = count => button('Print remaining ' + count + (count === 1 ? ' label' : ' labels'))
  function verifyJob(capture, count, proofs, ticket) {
    const { url, headers, body } = capture
    check(url.endsWith('/batch') && headers['x-dymo-ticket'] === 'fake-' + ticket, 'One fresh ticket per submission')
    check(headers['x-dymo-pairs'] === String(count) && headers['x-dymo-width'] === '300' &&
      headers['x-dymo-height'] === '709' && body.length === count * 38 * 709, 'Fixed-size page sequence')
    proofs.forEach((proof, index) => check(matches(body, proof, index), 'Wrong pixels at label ' + (index + 1)))
  }
  async function firstStep(count, proof) {
    const before = captures.length
    const ticket = checks
    check(await printFirst.isDisabled(), 'Require deliberate confirmation')
    await consent.check()
    await printFirst.click({ timeout: 5000 })
    await remaining(count - 1).waitFor({ timeout: 5000 })
    await dialog.getByText(paperEmpty ? /Out of labels/ : /^Ready$/).waitFor({ timeout: 5000 })
    check(checks === ticket + 1 && captures.length === before + 1, 'Only one label, then recheck')
    verifyJob(captures[before], 1, [proof], ticket)
    check(!await consent.isChecked() && await remaining(count - 1).isDisabled(), 'Require a new confirmation')
    check(await dialog.getByRole('spinbutton').evaluateAll(inputs => inputs.every(el => el.disabled)), 'Lock the plan')
    check(matches(await pixels(), proof), 'Return to the submitted first label for inspection')
  }
  async function finish(count, proofs) {
    const before = captures.length
    const ticket = checks
    await consent.check()
    await remaining(count - 1).click({ timeout: 5000 })
    await dialog.waitFor({ state: 'hidden', timeout: 10000 })
    check(captures.length === before + 1 && checks === ticket, 'Exactly one submission for the remainder')
    verifyJob(captures[before], count - 1, proofs.slice(1), ticket)
  }
  await page.route('**/api/dymo/**', route)
  try {
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.reload()
    for (const [name, text] of Object.entries({ 'Line 1': 'pBRP007', 'Line 2': 'Prep A', 'Line 3': 'BRP', 'Cap 1': '007' })) {
      await page.getByRole('textbox', { name, exact: true }).fill(text)
    }
    await click('Batch')
    await review()
    const text = await dialog.innerText()
    check(!/pair|tube first|dpi|dots|guides|Andwin|\bmm\b/i.test(text) && text.includes('Tube/cap combo'), 'Concise review')
    check(text.includes('I confirmed the label positioning is correct and label quantity is sufficient.'), 'Confirmation')
    const copies = number('Copies')
    check(await copies.inputValue() === '3' && await consent.isEnabled(), 'Three manual copies by default')
    const first = await pixels()
    check(first.length === 38 * 709 && first.some(Boolean), 'Nonempty default proof')
    check(capLineCount(first) === 1, 'One line in the default cap raster')
    await click('Cancel')
    check(checks === 1 && captures.length === 0, 'Opening and canceling only checks readiness')
    await page.getByRole('textbox', { name: 'Cap 2' }).fill('A')
    await page.getByRole('textbox', { name: 'Cap 3' }).fill('BRP')
    await review()
    await consent.check()
    await copies.fill('4')
    await ready()
    check(!await consent.isChecked() && await printFirst.isDisabled(), 'Copies revoke approval')
    for (const value of ['0', '1.5', '101']) {
      await copies.fill(value)
      check(await consent.isDisabled() && await image.count() === 0, 'Invalid count ' + value)
    }
    await copies.fill('3')
    await ready()
    const manual = await pixels()
    check(capLineCount(manual) === 3, 'All three cap lines in the manual copy proof')
    await firstStep(3, manual)
    await finish(3, [manual, manual, manual])

    const file = page.locator('input[type=file]')
    await file.setInputFiles('tests/fixtures/blank-row.xlsx')
    const invalid = page.getByRole('dialog', { name: 'Review import' })
    await invalid.getByRole('alert').filter({ hasText: /row 3.*empty row/i }).waitFor({ timeout: 4000 })
    check(await button('Import batch').count() === 0 && await button('Replace batch').count() === 0,
      'A single missing row stops import')
    await click('Cancel')
    await file.setInputFiles('public/DYMOmite-template.xlsx')
    await click('Import batch')
    await page.screenshot({ path: 'output/playwright/batch-editor.png', fullPage: true })
    await click('Next row')
    check(await page.getByRole('textbox', { name: 'Cap 1', exact: true }).textContent() === '008', 'Selected 008')
    await review()
    check(matches(await pixels(), first), 'Start at 007 despite selecting 008')
    await click('Next label')
    check(matches(await pixels(), first), 'Second copy of 007')
    await click('Next label')
    const last = await pixels()
    check(!matches(last, first), 'Distinct proof for 008')
    check(capLineCount(last) === 3, 'All three Excel cap lines in the batch proof')
    await click('Previous label')
    check(matches(await pixels(), first), 'Previous returns to the second 007')
    check(checks === 4 && captures.length === 2, 'Import and navigation are passive')
    const start = number('First label')
    check(await start.inputValue() === '1' && await number('Last label').inputValue() === '3', 'Whole workbook')
    await consent.check()
    await start.fill('2')
    await ready()
    check(!await consent.isChecked() && await printFirst.isDisabled(), 'Range revokes approval')
    await start.fill('1')
    await ready()
    await page.screenshot({ path: 'output/playwright/batch-print.png' })
    await click('Next label')
    await click('Next label')
    await firstStep(3, first)
    await finish(3, [first, first, last])

    await review()
    loseReply = true
    await consent.check()
    await click('Print first label')
    await dialog.getByText(/unknown|uncertain/i).first().waitFor({ timeout: 4000 })
    check(checks === 6 && captures.length === 5 && await printFirst.isDisabled(), 'Never advance on lost first reply')
    loseReply = false
    await click('Cancel')
    await review()
    await start.fill('2')
    await ready()
    paperEmpty = true
    await firstStep(2, first)
    check(await consent.isDisabled(), 'Block remainder if recheck fails')
    paperEmpty = false
    await verify()
    await finish(2, [first, last])

    // One-label ranges complete immediately, even in a multi-row workbook.
    await review()
    await start.fill('3')
    await ready()
    await consent.check()
    await click('Print 1 label')
    await dialog.waitFor({ state: 'hidden', timeout: 4000 })
    check(captures.length === 8 && checks === 10, 'One label needs one submission and no recheck')
    verifyJob(captures[7], 1, [last], checks)

    await review()
    await firstStep(3, first)
    await click('Cancel')
    check(captures.length === 9, 'Cancel after first label stops the run')
    await review()
    check(await printFirst.isDisabled() && !await consent.isChecked(), 'Reopening starts a new review')
    await firstStep(3, first)
    loseReply = true
    await consent.check()
    await remaining(2).click()
    await dialog.getByText(/unknown|uncertain/i).first().waitFor({ timeout: 4000 })
    check(captures.length === 11 && !await remaining(2).isVisible(), 'No retry after lost final reply')
    await click('Close')
    loseReply = false

    await click('Clear tube text')
    await click('Clear cap text')
    await click('Previous row')
    check(await button('Review and print batch').isDisabled() && await button('Test print').isDisabled() &&
      await page.getByText(/Printing blocked.*Row 3 is empty/).isVisible(), 'Blank edited row blocks every print path')
    await click('Next row')
    await page.getByRole('textbox', { name: 'Cap 1', exact: true }).fill('008')
    check(await button('Review and print batch').isEnabled(), 'Restoring a cap repairs the row')
    await click('Previous row')
    await click('Clear tube text')
    await click('Clear cap text')
    await click('Next row')
    check(await button('Review and print batch').isDisabled() && await button('Test print').isDisabled() &&
      await page.getByText(/Printing blocked.*Row 2 is empty/).isVisible(), 'No printing past a blank first row')
    await file.setInputFiles('tests/fixtures/DYMOmite-96.xlsx')
    await click('Replace batch')
    await review()
    check(checks === 15 && captures.length === 11, 'Only check readiness, never retry the lost transfer')
    const firstOf96 = await pixels()
    await click('Next label')
    const secondOf96 = await pixels()
    await firstStep(96, firstOf96)
    await finish(96, [firstOf96, secondOf96])
    return { result: 'PASS', mockChecks: checks, mockSubmissions: captures.length, largestBatch: 96 }
  } finally {
    await page.reload()
    await page.unroute('**/api/dymo/**', route)
  }
}
