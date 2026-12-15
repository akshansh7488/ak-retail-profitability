export async function readPdf(file) {
  if (file.size > 8_000_000) throw Error('Select a PDF up to 8 MB.');
  const pdfjs = await import('./vendor/pdf.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdf.worker.mjs', import.meta.url).href;
  const task = pdfjs.getDocument({data: new Uint8Array(await file.arrayBuffer()), useSystemFonts: true});
  const document = await task.promise;
  try {
    if (document.numPages > 100) throw Error('This PDF has more than 100 pages. Choose a shorter document.');
    const pages = [];
    let characters = 0;
    for (let number = 1; number <= document.numPages; number++) {
      const page = await document.getPage(number);
      const content = await page.getTextContent();
      const text = content.items.map(item => item.str || '').join(' ').replace(/\s+/g, ' ').trim();
      characters += text.length;
      if (characters > 1_000_000) throw Error('The PDF contains too much text for this reader.');
      pages.push({number, text});
      page.cleanup();
    }
    if (!characters) throw Error('No selectable text was found. Scanned PDFs need OCR before this site can search them.');
    return pages;
  } finally {
    await task.destroy();
  }
}
