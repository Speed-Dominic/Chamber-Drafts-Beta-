import test from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import { DISTRICT_TEMPLATES } from './templates.ts';
import {
  createDraftFromTemplate,
  formatDistrictNumeral,
  formatDistrictSubClause,
  resolveDistrictCrossRefs,
  runDistrictFinalCheck,
} from './utils.ts';
import { exportDistrictDocxBytes } from './districtDocxExporter.ts';

test('District Courts templates cover all 14 required draft categories cleanly', () => {
  assert.ok(DISTRICT_TEMPLATES.length >= 14, `Expected >= 14 templates, got ${DISTRICT_TEMPLATES.length}`);
  const ids = new Set(DISTRICT_TEMPLATES.map((t) => t.id));
  assert.equal(ids.size, DISTRICT_TEMPLATES.length, 'Template IDs must be unique');
  for (const tpl of DISTRICT_TEMPLATES) {
    assert.ok(tpl.name.length > 0);
    assert.ok(tpl.facts.length >= 1, `Template ${tpl.id} should have starter facts`);
    assert.ok(tpl.prayerClauses.length >= 1, `Template ${tpl.id} should have starter prayer`);
  }
});

test('Safe cross-reference renumbering updates automatically on paragraph reorder/delete', () => {
  const paras = [
    { id: 'p-1', text: 'प्रथम तथ्य' },
    { id: 'p-2', text: 'द्वितीय तथ्य' },
    { id: 'p-3', text: 'कंडिका {{पैरा:p-1}} एवं {{पैरा:p-2}} का संदर्भ।' },
  ];

  assert.equal(
    resolveDistrictCrossRefs(paras[2].text, paras, 'hindi'),
    'कंडिका १ एवं २ का संदर्भ।'
  );
  assert.equal(
    resolveDistrictCrossRefs(paras[2].text, paras, 'latin'),
    'कंडिका 1 एवं 2 का संदर्भ।'
  );

  // Reorder p-2 before p-1
  const reordered = [paras[1], paras[0], paras[2]];
  assert.equal(
    resolveDistrictCrossRefs(reordered[2].text, reordered, 'hindi'),
    'कंडिका २ एवं १ का संदर्भ।'
  );

  // Delete p-1
  const afterDelete = [paras[1], paras[2]];
  assert.equal(
    resolveDistrictCrossRefs(afterDelete[1].text, afterDelete, 'hindi'),
    'कंडिका [हटाई गई कंडिका] एवं १ का संदर्भ।'
  );

  assert.equal(formatDistrictNumeral(12, 'hindi'), '१२');
  assert.equal(formatDistrictSubClause(0), '(अ)');
  assert.equal(formatDistrictSubClause(2), '(स)');
});

test('Final Check detects empty fields, placeholders, doubled spaces, stray Latin punctuation, and manual numbers', () => {
  const draft = createDraftFromTemplate(DISTRICT_TEMPLATES[0], {
    advocateName: '',
    enrollmentNo: '',
    chamberLocation: 'जबलपुर',
  });
  draft.facts = [
    { id: 'f1', text: '1. यह कि वादी ने  दोहरा स्पेस व अंत में बिंदु लगाया है.' },
    { id: 'f2', text: 'यह कि [अधूरा विवरण] शेष है।' },
  ];

  const issues = runDistrictFinalCheck(draft);
  const ids = issues.map((i) => i.id);

  assert.ok(ids.includes('chk-court'), 'Should flag incomplete court name');
  assert.ok(ids.includes('chk-first-party'), 'Should flag empty first party');
  assert.ok(ids.includes('chk-advocate'), 'Should flag missing advocate signature block');
  assert.ok(ids.some((id) => id.startsWith('chk-dblspace-')), 'Should flag doubled spaces');
  assert.ok(ids.some((id) => id.startsWith('chk-latin-dot-')), 'Should flag trailing Latin period');
  assert.ok(ids.some((id) => id.startsWith('chk-manual-num-')), 'Should flag manual paragraph number prefix');
  assert.ok(ids.some((id) => id.startsWith('chk-ph-')), 'Should flag [अधूरा विवरण] placeholder');
});

test('DOCX exporter produces Legal 8.5x14in portrait XML with Mangal w:cs font, matching w:szCs, and preserved Devanagari conjuncts', async () => {
  const draft = createDraftFromTemplate(DISTRICT_TEMPLATES[0], {
    advocateName: 'रमेश कुमार शर्मा',
    enrollmentNo: 'MP/1234/2015',
    chamberLocation: 'जबलपुर (म.प्र.)',
  });
  draft.courtName = 'न्यायालय श्रीमान् व्यवहार न्यायाधीश (वरिष्ठ खण्ड), जबलपुर';
  draft.firstParties[0].name = 'श्री क्षत्रिय ज्ञानेश्वर श्रवण';
  draft.secondParties[0].name = 'श्री महेश प्रसाद वर्मा';
  draft.facts = [
    {
      id: 'fx-1',
      text: 'यह कि संयुक्ताक्षर क्ष, त्र, ज्ञ, श्र, हल्न्त क्, अनुस्वार अं, चंद्रबिन्दु आँ एवं नुक़्ता क़ का शुद्ध संरक्षण होना चाहिए।',
    },
  ];
  draft.pageSetup.fontSizePt = 14;
  draft.pageSetup.pageNumberDigits = 'hindi';

  const bytes = await exportDistrictDocxBytes(draft);
  assert.ok(bytes.byteLength > 2000, 'Generated DOCX archive must not be empty');

  const zip = await JSZip.loadAsync(bytes);
  const docXml = await zip.file('word/document.xml')?.async('string');
  const stylesXml = await zip.file('word/styles.xml')?.async('string');
  assert.ok(docXml, 'word/document.xml must exist');
  assert.ok(stylesXml, 'word/styles.xml must exist');

  // Legal size: 8.5in x 14in = 12240 x 20160 twips
  assert.match(docXml, /w:pgSz[^>]*w:w="12240"[^>]*w:h="20160"/, 'Page size must be Legal 8.5x14in');
  // Margins: left 1.5in (2160), others 1in (1440)
  assert.match(docXml, /w:pgMar[^>]*w:left="2160"/, 'Left margin must be 1.5in (2160 twips)');
  assert.match(docXml, /w:pgMar[^>]*w:top="1440"/, 'Top margin must be 1.0in (1440 twips)');
  // Devanagari page numbers
  assert.match(docXml, /w:pgNumType[^>]*w:fmt="hindiNumbers"/, 'Page numbers must use hindiNumbers format');

  // Mangal w:cs and w:szCs == w:sz (28 for 14pt)
  assert.match(docXml, /w:rFonts[^>]*w:cs="Mangal"/, 'Every run font must set w:cs="Mangal"');
  assert.match(docXml, /<w:sz w:val="28"\s*\/>[\s\S]*?<w:szCs w:val="28"\s*\/>/, 'w:szCs must match w:sz=28');

  // Preserve Devanagari Unicode text including conjuncts, nukta, chandrabindu
  assert.ok(docXml.includes('क्ष, त्र, ज्ञ, श्र'), 'Devanagari conjuncts must be preserved intact');
  assert.ok(docXml.includes('नुक़्ता'), 'Nukta character sequence must be preserved intact');
  assert.ok(docXml.includes('आँ'), 'Chandrabindu sequence must be preserved intact');
});
