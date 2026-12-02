import test from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { PETTY_ENGLISH_TEMPLATES } from './templatesEnglish.ts';
import { PETTY_HINDI_TEMPLATES } from './templatesHindi.ts';
import {
  computeNumberedPettyClauses,
  createPettyDocFromTemplate,
  resolvePettyCrossRefs,
  runPettyFinalCheck,
} from './utils.ts';
import { exportPettyDocxBytes } from './pettyDocxExporter.ts';
import { extractPettyTemplateFromBytes } from './templateExtractor.ts';
import type { PettyClause } from './types.ts';

test('Petty English & Hindi template libraries cover 25 distinct non-court document types cleanly', () => {
  assert.ok(PETTY_ENGLISH_TEMPLATES.length >= 25, `Expected >= 25 English templates, got ${PETTY_ENGLISH_TEMPLATES.length}`);
  assert.ok(PETTY_HINDI_TEMPLATES.length >= 25, `Expected >= 25 Hindi templates, got ${PETTY_HINDI_TEMPLATES.length}`);

  const enIds = new Set(PETTY_ENGLISH_TEMPLATES.map((t) => t.id));
  const hiIds = new Set(PETTY_HINDI_TEMPLATES.map((t) => t.id));
  assert.equal(enIds.size, PETTY_ENGLISH_TEMPLATES.length, 'English template IDs must be unique');
  assert.equal(hiIds.size, PETTY_HINDI_TEMPLATES.length, 'Hindi template IDs must be unique');

  for (const tpl of PETTY_ENGLISH_TEMPLATES) {
    assert.equal(tpl.language, 'english');
    assert.ok(tpl.clauses.length >= 1, `Template ${tpl.id} must have clauses`);
  }
  for (const tpl of PETTY_HINDI_TEMPLATES) {
    assert.equal(tpl.language, 'hindi');
    assert.ok(tpl.clauses.length >= 1, `Template ${tpl.id} must have clauses`);
  }
});

test('30+ clause commercial agreement auto-renumbers multi-level clauses and updates cross-references dynamically', () => {
  // Build 32 mixed level-1, level-2, and level-3 clauses
  const clauses: PettyClause[] = [];
  for (let i = 1; i <= 10; i++) {
    clauses.push({
      id: `c-main-${i}`,
      level: 1,
      heading: `Main Term ${i}`,
      text: `Operative covenant number ${i}.`,
    });
    clauses.push({
      id: `c-sub-${i}-1`,
      level: 2,
      text: `Sub-clause under term ${i}.`,
    });
    clauses.push({
      id: `c-item-${i}-a`,
      level: 3,
      text: `Specific item under term ${i}.`,
    });
  }
  clauses.push({
    id: 'c-xref-1',
    level: 1,
    heading: 'Indemnity Reference',
    text: 'Breach of Clause {{ref:c-main-5}}, Sub-clause {{ref:c-sub-5-1}}, or Item {{ref:c-item-5-a}} triggers termination.',
  });
  clauses.push({
    id: 'c-xref-2',
    level: 2,
    text: 'All obligations under Clause {{ref:c-main-1}} survive completion.',
  });

  assert.equal(clauses.length, 32);

  const initialNumbered = computeNumberedPettyClauses(clauses, 'english', 'latin');
  assert.equal(initialNumbered[12].numberLabel, '5.');
  assert.equal(initialNumbered[13].numberLabel, '5.1');
  assert.equal(initialNumbered[14].numberLabel, '(a)');
  assert.equal(
    resolvePettyCrossRefs(clauses[30].text, initialNumbered, 'english'),
    'Breach of Clause 5, Sub-clause 5.1, or Item 5.1(a) triggers termination.'
  );

  // Insert a new level-1 clause right at the start -> Clause 5 must shift to Clause 6 automatically
  const withInserted: PettyClause[] = [
    { id: 'c-inserted', level: 1, heading: 'Definitions', text: 'Inserted opening clause.' },
    ...clauses,
  ];
  const afterInsertNumbered = computeNumberedPettyClauses(withInserted, 'english', 'latin');
  assert.equal(
    resolvePettyCrossRefs(clauses[30].text, afterInsertNumbered, 'english'),
    'Breach of Clause 6, Sub-clause 6.1, or Item 6.1(a) triggers termination.'
  );

  // Delete c-sub-5-1 -> its cross-ref must clearly flag [REMOVED CLAUSE]
  const afterDelete = withInserted.filter((c) => c.id !== 'c-sub-5-1');
  const afterDeleteNumbered = computeNumberedPettyClauses(afterDelete, 'english', 'latin');
  assert.equal(
    resolvePettyCrossRefs(clauses[30].text, afterDeleteNumbered, 'english'),
    'Breach of Clause 6, Sub-clause [REMOVED CLAUSE], or Item 6(a) triggers termination.'
  );
});

test('Multi-chapter Society By-Laws support Hindi & English chapters, TOC generation, and real Word numbering XML', async () => {
  const enByLawsTpl = PETTY_ENGLISH_TEMPLATES.find((t) => t.id === 'pt-en-society-bylaws');
  const hiByLawsTpl = PETTY_HINDI_TEMPLATES.find((t) => t.id === 'pt-hi-society-bylaws');
  assert.ok(enByLawsTpl && hiByLawsTpl);

  const enDoc = createPettyDocFromTemplate(enByLawsTpl);
  enDoc.dateText = '15 March 2026';
  enDoc.placeText = 'Jabalpur, Madhya Pradesh';
  enDoc.parties[0].name = 'Narmada Residency Welfare Society';
  enDoc.pageSetup.includeTableOfContents = true;

  const enNumbered = computeNumberedPettyClauses(enDoc.clauses, 'english', 'latin');
  const enChapters = enNumbered.filter((n) => n.chapterNumberLabel);
  assert.ok(enChapters.length >= 5, 'English by-laws should define multiple numbered chapters');
  assert.equal(enChapters[0].chapterNumberLabel, 'CHAPTER I');

  const enBytes = await exportPettyDocxBytes(enDoc);
  const enZip = await JSZip.loadAsync(enBytes);
  const enDocXml = await enZip.file('word/document.xml')?.async('string');
  const enNumXml = await enZip.file('word/numbering.xml')?.async('string');
  assert.ok(enDocXml && enNumXml, 'English Society By-Laws DOCX must include document.xml and numbering.xml');
  assert.ok(enDocXml.includes('TOC'), 'English Society By-Laws DOCX with TOC enabled should emit Word TOC field');
  assert.ok(enDocXml.includes('<w:numPr>'), 'Clauses must use real Word numbering paragraphs');
  assert.ok(enDocXml.includes('w:pgSz w:w="11906" w:h="16838"'), 'Default English Petty page size must be A4');

  const hiDoc = createPettyDocFromTemplate(hiByLawsTpl);
  hiDoc.dateText = '१५/०३/२०२६';
  hiDoc.placeText = 'जबलपुर (म.प्र.)';
  hiDoc.parties[0].name = 'नर्मदा नगर कल्याण समिति';
  hiDoc.pageSetup.includeTableOfContents = true;

  const hiNumbered = computeNumberedPettyClauses(hiDoc.clauses, 'hindi', 'hindi');
  const hiChapters = hiNumbered.filter((n) => n.chapterNumberLabel);
  assert.ok(hiChapters.length >= 5, 'Hindi by-laws should define multiple numbered chapters');
  assert.equal(hiChapters[0].chapterNumberLabel, 'अध्याय १');
  assert.equal(hiNumbered[0].numberLabel, '१.');
});

test('Hindi Legal DOCX exports 8.5x14in portrait with Mangal w:cs, w:szCs==28 (14pt), schedule table, and conjuncts', async () => {
  const hiRentTpl = PETTY_HINDI_TEMPLATES.find((t) => t.id === 'pt-hi-rent-lease');
  assert.ok(hiRentTpl);

  const doc = createPettyDocFromTemplate(hiRentTpl);
  doc.parties[0].name = 'श्री क्षत्रिय ज्ञानेश्वर श्रवण';
  doc.parties[1].name = 'श्री महेश प्रसाद वर्मा';
  doc.clauses.push({
    id: 'hi-conj-1',
    level: 2,
    heading: 'संयुक्ताक्षर परीक्षण',
    text: 'संयुक्ताक्षर क्ष, त्र, ज्ञ, श्र, हल्न्त क्, अनुस्वार अं, चंद्रबिन्दु आँ, नुक़्ता क़ तथा र्‍ (ZWJ/ZWNJ) अक्षुण्ण रहें।',
  });
  doc.schedules[0].rows[0] = ['मकान क्रमांक', '४२-ए, सिविल लाइन्स'];

  const bytes = await exportPettyDocxBytes(doc);
  const zip = await JSZip.loadAsync(bytes);
  const docXml = await zip.file('word/document.xml')?.async('string');
  const numXml = await zip.file('word/numbering.xml')?.async('string');
  assert.ok(docXml && numXml);

  // Legal portrait: 8.5in = 12240 twips, 14in = 20160 twips
  assert.ok(docXml.includes('w:pgSz w:w="12240" w:h="20160"'), 'Hindi Petty doc defaults to Legal size');
  // 14pt => 28 half-points on both w:sz and w:szCs, and Mangal complex-script font
  assert.ok(docXml.includes('w:cs="Mangal"'), 'Hindi DOCX runs must set w:cs="Mangal"');
  assert.ok(docXml.includes('<w:sz w:val="28"/><w:szCs w:val="28"/>'), '14pt Hindi body must keep matching w:szCs="28"');
  // Schedule table cell content preserved
  assert.ok(docXml.includes('४२-ए, सिविल लाइन्स'), 'Schedule table rows must export into DOCX XML');
  // Conjuncts preserved cleanly
  assert.ok(docXml.includes('क्ष, त्र, ज्ञ, श्र, हल्न्त क्, अनुस्वार अं, चंद्रबिन्दु आँ, नुक़्ता क़'), 'All Devanagari conjuncts and diacritics must be preserved');
  // Hindi numbers format
  assert.ok(docXml.includes('hindiNumbers'), 'Hindi page numbering must specify hindiNumbers');
  assert.ok(numXml.includes('hindiNumbers'), 'Hindi clause numbering XML must include hindiNumbers');
});

test('English DOCX applies selected English font and 12pt size across XML', async () => {
  const enTpl = PETTY_ENGLISH_TEMPLATES.find((t) => t.id === 'pt-en-legal-notice');
  assert.ok(enTpl);

  const doc = createPettyDocFromTemplate(enTpl);
  doc.pageSetup.paperSize = 'LEGAL';
  doc.pageSetup.englishFont = 'Calibri';
  doc.pageSetup.fontSizePt = 12;
  doc.parties[0].name = 'Rohan Malhotra';
  doc.parties[1].name = 'Karan Traders';

  const bytes = await exportPettyDocxBytes(doc);
  const zip = await JSZip.loadAsync(bytes);
  const docXml = await zip.file('word/document.xml')?.async('string');
  assert.ok(docXml);
  assert.ok(docXml.includes('w:pgSz w:w="12240" w:h="20160"'), 'Switchable Legal page size works for English');
  assert.ok(docXml.includes('Calibri'), 'Selected English font Calibri must appear in XML');
  assert.ok(docXml.includes('<w:sz w:val="24"/>'), '12pt English body must emit 24 half-points');
});

test('Final Check flags missing fields, unfilled placeholders, broken cross-refs, undefined/inconsistent terms, and mixed punctuation', () => {
  const enTpl = PETTY_ENGLISH_TEMPLATES.find((t) => t.id === 'pt-en-general-contract');
  assert.ok(enTpl);
  const enDoc = createPettyDocFromTemplate(enTpl);
  enDoc.dateText = '';
  enDoc.placeText = '';
  enDoc.executionNote = '';
  enDoc.definedTerms = [{ id: 'dt1', term: 'Service Provider', definition: 'The Vendor.' }];
  enDoc.clauses = [
    {
      id: 'cl-1',
      level: 2, // orphan level 2 before level 1
      text: 'The service provider shall  comply with [____] and Clause {{ref:deleted-id}}, hereinafter called "Contractor" नमस्ते.',
    },
  ];

  const enIssues = runPettyFinalCheck(enDoc).map((i) => i.id);
  assert.ok(enIssues.includes('pt-chk-date-place'));
  assert.ok(enIssues.includes('pt-chk-execution'));
  assert.ok(enIssues.some((id) => id.startsWith('pt-chk-gap-l2-')));
  assert.ok(enIssues.some((id) => id.startsWith('pt-chk-xref-')));
  assert.ok(enIssues.some((id) => id.startsWith('pt-chk-ph-')));
  assert.ok(enIssues.some((id) => id.startsWith('pt-chk-dbl-')));
  assert.ok(enIssues.some((id) => id.startsWith('pt-chk-wronglang-')));
  assert.ok(enIssues.some((id) => id.startsWith('pt-chk-def-case-')));
  assert.ok(enIssues.some((id) => id.startsWith('pt-chk-undef-')));

  const hiTpl = PETTY_HINDI_TEMPLATES.find((t) => t.id === 'pt-hi-affidavit');
  assert.ok(hiTpl);
  const hiDoc = createPettyDocFromTemplate(hiTpl);
  hiDoc.clauses = [
    { id: 'hcl-1', level: 1, text: '1. यह कि मैं  शपथपूर्वक कथन करता हूँ.' },
  ];
  const hiIssues = runPettyFinalCheck(hiDoc).map((i) => i.id);
  assert.ok(hiIssues.some((id) => id.startsWith('pt-chk-dot-')), 'Should flag stray Latin period in Hindi text');
  assert.ok(hiIssues.some((id) => id.startsWith('pt-chk-manualnum-')), 'Should flag manual clause number prefix');
  assert.ok(hiIssues.some((id) => id.startsWith('pt-chk-dbl-')), 'Should flag doubled spaces in Hindi');
});

test('Template extractor parses Word (.docx) English A4 and Hindi Legal formats with clauses and schedules', async () => {
  // 1. English A4 Calibri Contract with Schedule table
  const enTpl = PETTY_ENGLISH_TEMPLATES.find((t) => t.id === 'pt-en-rent-lease');
  assert.ok(enTpl);
  const enSrc = createPettyDocFromTemplate(enTpl);
  enSrc.pageSetup.paperSize = 'A4';
  enSrc.pageSetup.englishFont = 'Calibri';
  enSrc.pageSetup.fontSizePt = 12;
  enSrc.pageSetup.margins = { top: 1.0, right: 0.75, bottom: 1.0, left: 1.5 };
  enSrc.parties[0].name = 'Arjun Sharma';
  enSrc.parties[1].name = 'Vikram Patel';

  const enDocxBytes = await exportPettyDocxBytes(enSrc);
  const enExtracted = await extractPettyTemplateFromBytes(enDocxBytes, 'Commercial_Lease_Sample.docx');

  assert.equal(enExtracted.template.language, 'english');
  assert.equal(enExtracted.template.defaultPageSetup?.paperSize, 'A4');
  assert.equal(enExtracted.template.defaultPageSetup?.englishFont, 'Calibri');
  assert.equal(enExtracted.template.defaultPageSetup?.margins?.left, 1.5);
  assert.ok(enExtracted.template.defaultTitle.includes('RENT AGREEMENT'));
  assert.ok(enExtracted.template.recitals.length >= 1);
  assert.ok(enExtracted.template.clauses.length >= 5);
  assert.ok(enExtracted.template.schedules.length >= 1, 'Schedule table must be extracted from Word table XML');

  // Verify newly created doc from extracted template inherits extracted pageSetup
  const createdFromExtracted = createPettyDocFromTemplate(enExtracted.template);
  assert.equal(createdFromExtracted.pageSetup.paperSize, 'A4');
  assert.equal(createdFromExtracted.pageSetup.englishFont, 'Calibri');
  assert.equal(createdFromExtracted.pageSetup.margins.right, 0.75);

  // 2. Hindi Legal Mangal DOCX extraction
  const hiTpl = PETTY_HINDI_TEMPLATES.find((t) => t.id === 'pt-hi-rent-lease');
  assert.ok(hiTpl);
  const hiSrc = createPettyDocFromTemplate(hiTpl);
  hiSrc.parties[0].name = 'श्री रमेश तिवारी';
  hiSrc.parties[1].name = 'श्री सुरेश दुबे';
  const hiDocxBytes = await exportPettyDocxBytes(hiSrc);
  const hiExtracted = await extractPettyTemplateFromBytes(hiDocxBytes, 'किरायानामा_नमूना.docx');

  assert.equal(hiExtracted.template.language, 'hindi');
  assert.equal(hiExtracted.template.defaultPageSetup?.paperSize, 'LEGAL');
  assert.equal(hiExtracted.template.defaultPageSetup?.fontSizePt, 14);
  assert.ok(hiExtracted.template.clauses.length >= 5);
  assert.ok(hiExtracted.template.schedules.length >= 1);
});

test('Template extractor parses text-based PDF (.pdf) geometry, recitals, numbered clauses, and rejects empty PDFs cleanly', async () => {
  const pdfDoc = await PDFDocument.create();
  const font = await pdfDoc.embedFont(StandardFonts.TimesRoman);
  // Legal page: 612 x 1008 pt (8.5 x 14 in)
  const page = pdfDoc.addPage([612, 1008]);
  page.drawText('SERVICE AGREEMENT', { x: 220, y: 920, size: 15, font });
  page.drawText('THIS SERVICE AGREEMENT is made on 10 March 2026 BY AND BETWEEN:', { x: 108, y: 880, size: 11, font });
  page.drawText('WHEREAS the Company desires to engage Consultant for advisory services;', { x: 108, y: 840, size: 11, font });
  page.drawText('1. Scope of Services: Consultant shall deliver legal audit reports.', { x: 108, y: 800, size: 11, font });
  page.drawText('1.1 Reports shall be submitted monthly.', { x: 126, y: 775, size: 11, font });
  page.drawText('(a) Electronic copy in PDF and DOCX.', { x: 144, y: 750, size: 11, font });
  page.drawText('2. Confidentiality: All client records hereinafter referred to as "Confidential Info" remain secret.', { x: 108, y: 715, size: 11, font });
  page.drawText('IN WITNESS WHEREOF the parties have signed this agreement.', { x: 108, y: 670, size: 11, font });

  const pdfBytes = new Uint8Array(await pdfDoc.save());
  const res = await extractPettyTemplateFromBytes(pdfBytes, 'Service_Contract_Legal.pdf');

  assert.equal(res.template.language, 'english');
  assert.equal(res.template.defaultTitle, 'SERVICE AGREEMENT');
  assert.equal(res.template.defaultPageSetup?.paperSize, 'LEGAL');
  assert.equal(res.template.defaultPageSetup?.margins?.left, 1.5);
  assert.ok(res.template.recitals.some((r) => r.includes('WHEREAS the Company')));
  assert.ok(res.template.clauses.some((c) => c.level === 1 && c.text.includes('Consultant shall deliver')));
  assert.ok(res.template.clauses.some((c) => c.level === 2 && c.text.includes('Reports shall be submitted')));
  assert.ok(res.template.clauses.some((c) => c.level === 3 && c.text.includes('Electronic copy')));
  assert.ok(res.template.definedTerms.some((d) => d.term === 'Confidential Info'));

  // Blank image-only PDF must reject with helpful error
  const blankPdf = await PDFDocument.create();
  blankPdf.addPage([595, 842]);
  const blankBytes = new Uint8Array(await blankPdf.save());
  await assert.rejects(
    () => extractPettyTemplateFromBytes(blankBytes, 'Scanned_ScanOnly.pdf'),
    /scanned image PDF/i
  );
});

