"""Bake the Atrium texture using Python Playwright and system Chromium."""
from base64 import b64decode
from pathlib import Path
from playwright.sync_api import sync_playwright

source = Path(__file__).resolve()
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path='/usr/bin/chromium')
    page = browser.new_page()
    image = page.evaluate(source.with_suffix('.mjs').read_text())
    browser.close()
    assert image.startswith('data:image/webp;base64,')
    output = source.parents[1] / 'assets/maps/atrium-panels.webp'
    output.write_bytes(b64decode(image.split(',', 1)[1]))
