export async function downloadMonthlyGradesPdf(
  html: string,
  filename = 'قائمة الدرجات الشهرية.pdf',
) {
  const [{ jsPDF }, html2canvasModule] = await Promise.all([
    import('jspdf'),
    import('html2canvas-pro'),
  ]);
  const html2canvas = html2canvasModule.default;

  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.cssText = 'position:fixed;left:-16000px;top:0;width:1200px;height:900px;border:0;background:#fff;';
  document.body.appendChild(iframe);

  try {
    const loaded = new Promise<void>((resolve, reject) => {
      iframe.onload = () => resolve();
      iframe.onerror = () => reject(new Error('تعذر تجهيز صفحات PDF'));
    });
    iframe.srcdoc = html;
    await loaded;

    const frameDocument = iframe.contentDocument;
    if (!frameDocument) throw new Error('تعذر قراءة جدول الدرجات للتصدير');

    await frameDocument.fonts.ready;
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));

    const pages = Array.from(frameDocument.querySelectorAll<HTMLElement>('.sheet'));
    if (!pages.length) throw new Error('ماكو صفحات جاهزة للتصدير');

    const pdf = new jsPDF({
      orientation: 'landscape',
      unit: 'mm',
      format: 'a4',
      compress: true,
      putOnlyUsedFonts: true,
    });

    for (let index = 0; index < pages.length; index++) {
      const page = pages[index];
      const canvas = await html2canvas(page, {
        scale: 2.5,
        backgroundColor: '#FFFFFF',
        logging: false,
        useCORS: false,
        width: 1122,
        height: 794,
        windowWidth: 1200,
        windowHeight: 900,
        scrollX: 0,
        scrollY: 0,
      });

      if (index > 0) pdf.addPage('a4', 'landscape');
      pdf.addImage(canvas.toDataURL('image/png'), 'PNG', 0, 0, 297, 210, undefined, 'FAST');
    }

    pdf.setProperties({
      title: filename.replace(/\.pdf$/i, ''),
      subject: 'قائمة الدرجات الشهرية',
      creator: 'School Management System',
    });
    pdf.save(filename.toLowerCase().endsWith('.pdf') ? filename : filename + '.pdf');
  } finally {
    iframe.remove();
  }
}
