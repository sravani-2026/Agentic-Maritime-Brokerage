import "./ManualPage.css";

function wrapPdfText(value, maxLength) {
  const words = String(value).replace(/[^\x20-\x7E]/g, "").split(/\s+/);
  const lines = [];
  let line = "";

  words.forEach(word => {
    if (line && `${line} ${word}`.length > maxLength) {
      lines.push(line);
      line = word;
    } else {
      line = line ? `${line} ${word}` : word;
    }
  });

  if (line) lines.push(line);
  return lines.length ? lines : [""];
}

function pdfText(text, x, y, font = "F1", size = 10, color = "0.12 0.21 0.31") {
  const safeText = String(text)
    .replace(/[^\x20-\x7E]/g, "")
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");

  return `BT /${font} ${size} Tf ${color} rg ${x} ${y} Td (${safeText}) Tj ET`;
}

function createManualPdf(manual) {
  const pages = [];
  const addPage = (bodyPage = false) => {
    const operations = [];
    pages.push(operations);
    if (bodyPage) {
      operations.push(pdfText("MARITIME BROKERAGE  /  PLATFORM MANUAL", 48, 754, "F2", 9, "0.08 0.25 0.43"));
      operations.push("0.74 0.81 0.88 RG 48 742 m 564 742 l S");
      return { operations, y: 718 };
    }
    return { operations, y: 730 };
  };

  const cover = addPage();
  cover.operations.push("0.04 0.16 0.29 rg 0 0 612 792 re f");
  cover.operations.push(pdfText("MARITIME BROKERAGE", 52, 690, "F2", 12, "0.55 0.82 0.96"));
  cover.operations.push(pdfText(manual.title, 52, 608, "F2", 30, "1 1 1"));
  cover.operations.push(pdfText("Step-by-step platform guide", 52, 570, "F1", 15, "0.85 0.91 0.97"));
  cover.operations.push("0.15 0.48 0.72 rg 52 528 90 4 re f");
  wrapPdfText(manual.subtitle, 64).forEach((line, index) => {
    cover.operations.push(pdfText(line, 52, 488 - index * 19, "F1", 11, "0.85 0.91 0.97"));
  });
  cover.operations.push(pdfText("Use the table of contents to find each task.", 52, 96, "F1", 10, "0.78 0.86 0.93"));

  const contentsPage = addPage();
  contentsPage.operations.push(pdfText("Contents", 48, 710, "F2", 22, "0.08 0.25 0.43"));
  contentsPage.operations.push(pdfText(manual.title, 48, 686, "F1", 10, "0.36 0.43 0.51"));
  let contentsY = 646;
  const sectionsWithPages = [];
  const contentPage = addPage(true);

  const ensureSpace = (height, state) => {
    if (state.y - height < 58) {
      return addPage(true);
    }
    return state;
  };
  const addLines = (lines, state, { font = "F1", size = 10, lineHeight = 14, x = 56, color } = {}) => {
    const height = lines.length * lineHeight;
    state = ensureSpace(height, state);
    lines.forEach(line => {
      state.operations.push(pdfText(line, x, state.y, font, size, color));
      state.y -= lineHeight;
    });
    state.y -= 4;
    return state;
  };

  let currentPage = contentPage;
  manual.sections.forEach((section, sectionIndex) => {
    currentPage = ensureSpace(48, currentPage);
    sectionsWithPages.push({
      number: sectionIndex + 1,
      title: section.title,
      page: pages.length
    });
    currentPage.operations.push(pdfText(`${sectionIndex + 1}. ${section.title}`, 48, currentPage.y, "F2", 15, "0.08 0.25 0.43"));
    currentPage.y -= 24;
    if (section.intro) {
      currentPage = addLines(wrapPdfText(section.intro, 94), currentPage);
    }
    section.steps.forEach((step, stepIndex) => {
      const stepLines = wrapPdfText(`${stepIndex + 1}. ${step}`, 88);
      currentPage = addLines(stepLines, currentPage, { x: 62, lineHeight: 14 });
    });
    currentPage.y -= 10;
  });

  sectionsWithPages.forEach(section => {
    const line = `${String(section.number).padStart(2, "0")}  ${section.title}`;
    contentsPage.operations.push(pdfText(line, 52, contentsY, "F1", 11, "0.12 0.21 0.31"));
    contentsPage.operations.push(pdfText(String(section.page), 535, contentsY, "F2", 11, "0.08 0.25 0.43"));
    contentsY -= 28;
  });

  pages.slice(1).forEach((operations, index) => {
    const pageNumber = index + 2;
    operations.push("0.74 0.81 0.88 RG 48 46 m 564 46 l S");
    operations.push(pdfText(manual.title, 48, 30, "F1", 8, "0.36 0.43 0.51"));
    operations.push(pdfText(`Page ${pageNumber}`, 520, 30, "F1", 8, "0.36 0.43 0.51"));
  });

  const objects = [];
  const setObject = (id, value) => {
    objects[id] = value;
  };
  setObject(1, "<< /Type /Catalog /Pages 2 0 R >>");
  setObject(2, `<< /Type /Pages /Kids [${pages.map((_, index) => `${5 + index * 2} 0 R`).join(" ")}] /Count ${pages.length} >>`);
  setObject(3, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  setObject(4, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>");

  pages.forEach((operations, index) => {
    const pageId = 5 + index * 2;
    const streamId = pageId + 1;
    const stream = operations.join("\n");
    setObject(pageId, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${streamId} 0 R >>`);
    setObject(streamId, `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
  });

  let document = "%PDF-1.4\n";
  const offsets = [0];
  for (let id = 1; id < objects.length; id += 1) {
    offsets[id] = document.length;
    document += `${id} 0 obj\n${objects[id]}\nendobj\n`;
  }
  const xrefOffset = document.length;
  document += `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
  for (let id = 1; id < objects.length; id += 1) {
    document += `${String(offsets[id]).padStart(10, "0")} 00000 n \n`;
  }
  document += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return new Blob([document], { type: "application/pdf" });
}

function downloadManual(manual) {
  const url = URL.createObjectURL(createManualPdf(manual));
  const link = document.createElement("a");
  link.href = url;
  link.download = manual.fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function ManualPage({ manual, onBack }) {
  return (
    <article className="manual-page panel">
      <header className="manual-page__header">
        <div>
          <span className="manual-page__eyebrow">MARITIME BROKERAGE PLATFORM GUIDE</span>
          <h1>{manual.title}</h1>
          <p>{manual.subtitle}</p>
        </div>
        <div className="manual-page__actions">
          <button type="button" className="manual-page__download" onClick={() => downloadManual(manual)}>
            Download PDF
          </button>
          <button type="button" className="manual-page__back" onClick={onBack}>
            Back to Dashboard
          </button>
        </div>
      </header>

      <nav className="manual-page__contents" aria-label={`${manual.title} contents`}>
        <h2>Table of contents</h2>
        <ol>
          {manual.sections.map((section, index) => (
            <li key={section.title}>
              <a href={`#manual-section-${index + 1}`}>
                <span>{String(index + 1).padStart(2, "0")}</span>
                {section.title}
              </a>
            </li>
          ))}
        </ol>
      </nav>

      <div className="manual-page__sections">
        {manual.sections.map((section, index) => (
          <section
            className="manual-page__section"
            id={`manual-section-${index + 1}`}
            key={section.title}
          >
            <span className="manual-page__section-number">
              {String(index + 1).padStart(2, "0")}
            </span>
            <div>
              <h2>{section.title}</h2>
              {section.intro && <p className="manual-page__intro">{section.intro}</p>}
              <ol>
                {section.steps.map((step, stepIndex) => (
                  <li key={`${section.title}-${stepIndex}`}>{step}</li>
                ))}
              </ol>
            </div>
          </section>
        ))}
      </div>
    </article>
  );
}
