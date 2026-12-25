/**
 * Monthly grades PDF export uses the browser's native print engine.
 * This keeps Arabic text as selectable vector text (not a low-resolution
 * screenshot), preserves Arabic shaping/RTL, and avoids rasterized grade digits.
 * The browser opens its print dialog; choose "Save as PDF".
 */
export async function downloadMonthlyGradesPdf(
  html: string,
  filename = 'ÙØ§Ø¦ÙØ© Ø§ÙØ¯Ø±Ø¬Ø§Øª Ø§ÙØ´ÙØ±ÙØ©.pdf',
) {
  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.title = 'ÙØ¹Ø§ÙÙØ© PDF ÙÙØ§Ø¦ÙØ© Ø§ÙØ¯Ø±Ø¬Ø§Øª Ø§ÙØ´ÙØ±ÙØ©';
  iframe.style.cssText =
    'position:fixed;left:-16000px;top:0;width:1200px;height:900px;border:0;background:#fff;';
  document.body.appendChild(iframe);

  try {
    const loaded = new Promise<void>((resolve, reject) => {
      iframe.onload = () => resolve();
      iframe.onerror = () => reject(new Error('ØªØ¹Ø°Ø± ØªØ¬ÙÙØ² ÙØ³ØªÙØ¯ Ø§ÙØ·Ø¨Ø§Ø¹Ø©'));
    });

    iframe.srcdoc = html;
    await loaded;

    const frameWindow = iframe.contentWindow;
    const frameDocument = iframe.contentDocument;
    if (!frameWindow || !frameDocument) {
      throw new Error('ØªØ¹Ø°Ø± ÙØªØ­ ÙØ³ØªÙØ¯ ÙØ§Ø¦ÙØ© Ø§ÙØ¯Ø±Ø¬Ø§Øª');
    }

    // Give the browser's layout engine time to finish Arabic shaping and pagination.
    await frameDocument.fonts.ready;
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() =>
        requestAnimationFrame(() => resolve()),
      ),
    );

    const title = filename.replace(/\.pdf$/i, '');
    frameDocument.title = title;

    const printStyle = frameDocument.createElement('style');
    printStyle.textContent = `
      @page { size: A4 landscape; margin: 0; }
      html, body {
        width: 297mm !important;
        margin: 0 !important;
        padding: 0 !important;
        background: #fff !important;
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
      }
      .sheet {
        width: 297mm !important;
        height: 210mm !important;
        min-height: 210mm !important;
        max-height: 210mm !important;
        margin: 0 !important;
        padding: 3mm 8mm !important;
        overflow: hidden !important;
        box-shadow: none !important;
        page-break-after: always !important;
        break-after: page !important;
      }
      .sheet:last-child {
        page-break-after: auto !important;
        break-after: auto !important;
      }
      table { page-break-inside: avoid !important; break-inside: avoid !important; }
      tr { page-break-inside: avoid !important; break-inside: avoid !important; }
      th, td { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    `;
    frameDocument.head.appendChild(printStyle);

    // Native print creates real text/vector output and retains browser Arabic shaping.
    frameWindow.focus();
    frameWindow.print();

    // Do not remove the iframe while the native print dialog is open.
    frameWindow.addEventListener('afterprint', () => {
      iframe.remove();
    }, { once: true });
  } catch (error) {
    iframe.remove();
    throw error;
  }
}
